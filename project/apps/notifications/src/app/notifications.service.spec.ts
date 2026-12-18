import { ConfigService } from '@nestjs/config';
import { BadGatewayException, ConflictException } from '@nestjs/common';
import { createConnection, Connection } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { SMTPServer } from 'smtp-server';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { AddressInfo } from 'node:net';
import {
  DomainEvent,
  EventBus,
  InvalidEventError,
} from '@readme/shared-messaging';
import {
  Delivery,
  DigestLock,
  notificationModels,
  Publication,
  Subscriber,
} from './notification.schemas';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsService } from './notifications.service';
import { SmtpMailer } from './mailer';

jest.setTimeout(120000);
describe('Notifications with MongoDB and local SMTP', () => {
  let mongo: MongoMemoryServer, connection: Connection, smtp: SMTPServer;
  let repository: NotificationsRepository,
    service: NotificationsService,
    mailer: SmtpMailer,
    bus: EventBus;
  const messages: string[] = [];
  const userId = randomUUID(),
    postId = randomUUID();
  const user: DomainEvent = {
    id: `test:${randomUUID()}`,
    type: 'user.registered',
    version: 1,
    occurredAt: new Date().toISOString(),
    data: { id: userId, email: 'reader@example.com', name: 'Test Reader' },
  };
  const post = (version: number, status = 'published'): DomainEvent => ({
    id: `test:${randomUUID()}`,
    type: 'post.changed',
    version,
    occurredAt: new Date().toISOString(),
    data: {
      id: postId,
      title: 'A new Readme post',
      url: 'http://example.com/post',
      status,
    },
  });
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({
      binary: {
        version: '8.0.17',
        downloadDir: resolve(__dirname, '../../../../.cache/mongodb-binaries'),
      },
    });
    connection = await createConnection(
      mongo.getUri('notifications-test'),
    ).asPromise();
    for (const model of notificationModels)
      connection.model(model.name, model.schema);
    repository = new NotificationsRepository(
      connection.model<Subscriber>(Subscriber.name),
      connection.model<Publication>(Publication.name),
      connection.model<Delivery>(Delivery.name),
      connection.model<DigestLock>(DigestLock.name),
    );
    smtp = new SMTPServer({
      authOptional: true,
      disableReverseLookup: true,
      disabledCommands: ['AUTH', 'STARTTLS'],
      onData(stream, _session, callback) {
        let text = '';
        stream.on('data', (data) => {
          text += String(data);
        });
        stream.on('end', () => {
          messages.push(text);
          callback();
        });
      },
    });
    await new Promise<void>((done) => smtp.listen(0, '127.0.0.1', done));
    mailer = new SmtpMailer(
      new ConfigService({
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: (smtp.server.address() as AddressInfo).port,
        SMTP_SECURE: 'false',
        MAIL_FROM: 'readme@example.com',
      }),
    );
    bus = new EventBus(new ConfigService({}));
    service = new NotificationsService(repository, mailer, bus);
  });
  beforeEach(async () => {
    messages.length = 0;
    for (const model of Object.values(connection.models))
      await model.deleteMany({});
  });
  afterAll(async () => {
    mailer?.onModuleDestroy();
    await bus?.onModuleDestroy();
    if (smtp) await new Promise<void>((done) => smtp.close(done));
    await connection?.close();
    await mongo?.stop();
  });
  it('sends one digest per recipient and does not resend delivered posts', async () => {
    await service.ingest(user);
    await service.ingest(user);
    await service.ingest(post(1));
    expect(await service.dispatch()).toEqual({ sent: 1 });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('http://example.com/post');
    expect(await service.dispatch()).toEqual({ sent: 0 });
    expect(messages).toHaveLength(1);
  });
  it('ignores stale events and excludes drafts/deleted publications', async () => {
    await service.ingest(user);
    await service.ingest(post(3, 'draft'));
    await service.ingest(post(2));
    expect(await service.dispatch()).toEqual({ sent: 0 });
    await service.ingest(post(4));
    await service.ingest(post(5, 'deleted'));
    expect(await service.dispatch()).toEqual({ sent: 0 });
  });
  it('retains failed mail for retry and serializes dispatch requests', async () => {
    await service.ingest(user);
    await service.ingest(post(1));
    const failed = new NotificationsService(
      repository,
      {
        digest: async () => {
          throw new BadGatewayException();
        },
      },
      bus,
    );
    await expect(failed.dispatch()).rejects.toBeInstanceOf(BadGatewayException);
    expect(await service.dispatch()).toEqual({ sent: 1 });
    const owner = await repository.lock();
    await expect(service.dispatch()).rejects.toBeInstanceOf(ConflictException);
    if (owner) await repository.unlock(owner);
  });
  it('rejects invalid broker data', async () => {
    await expect(
      service.ingest({ ...user, data: { id: userId, email: 'invalid' } }),
    ).rejects.toBeInstanceOf(InvalidEventError);
  });
  (process.env.RABBITMQ_TEST_URL ? it : it.skip)(
    'receives confirmed RabbitMQ messages (CI)',
    async () => {
      const liveBus = new EventBus(
        new ConfigService({ RABBITMQ_URL: process.env.RABBITMQ_TEST_URL }),
      );
      try {
        await liveBus.consume((event) => service.ingest(event));
        await liveBus.publish(user);
        await liveBus.publish(post(1));
        for (
          let attempt = 0;
          attempt < 50 && !(await repository.users()).length;
          attempt++
        )
          await new Promise((done) => setTimeout(done, 100));
        for (
          let attempt = 0;
          attempt < 50 && !(await repository.publications()).length;
          attempt++
        )
          await new Promise((done) => setTimeout(done, 100));
        expect(await service.dispatch()).toEqual({ sent: 1 });
      } finally {
        await liveBus.onModuleDestroy();
      }
    },
  );
});
