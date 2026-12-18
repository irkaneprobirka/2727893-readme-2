import { Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  Channel,
  ChannelModel,
  ConfirmChannel,
  connect,
  ConsumeMessage,
} from 'amqplib';

export interface DomainEvent {
  id: string;
  type: 'user.registered' | 'post.changed';
  occurredAt: string;
  version: number;
  data: Record<string, unknown>;
}
const EXCHANGE = 'readme.events';
const QUEUE = 'readme.notifications';
const RETRY = 'readme.notifications.retry';
export class InvalidEventError extends Error {}

async function topology(channel: Channel): Promise<void> {
  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
  await channel.assertExchange('readme.dead', 'fanout', { durable: true });
  await channel.assertQueue('readme.notifications.dead', { durable: true });
  await channel.bindQueue('readme.notifications.dead', 'readme.dead', '');
  await channel.assertQueue(QUEUE, {
    durable: true,
    deadLetterExchange: 'readme.dead',
  });
  await channel.bindQueue(QUEUE, EXCHANGE, '#');
  await channel.assertQueue(RETRY, {
    durable: true,
    messageTtl: 5000,
    deadLetterExchange: EXCHANGE,
  });
}

@Injectable()
export class EventBus implements OnModuleDestroy {
  private connection?: ChannelModel;
  private publisher?: Promise<ConfirmChannel>;
  private stopped = false;
  private consumerStarted = false;
  constructor(private readonly config: ConfigService) {}
  get enabled(): boolean {
    return Boolean(this.config.get('RABBITMQ_URL'));
  }
  private async channel(): Promise<ConfirmChannel> {
    if (this.stopped) throw new Error('Event bus is stopping');
    if (!this.publisher)
      this.publisher = this.open().catch((error) => {
        this.publisher = undefined;
        throw error;
      });
    return this.publisher;
  }
  private async open(): Promise<ConfirmChannel> {
    const connection = await connect(
      this.config.getOrThrow<string>('RABBITMQ_URL'),
      { timeout: 5000 },
    );
    this.connection = connection;
    connection.on('error', () => {
      this.publisher = undefined;
    });
    connection.on('close', () => {
      this.publisher = undefined;
      this.consumerStarted = false;
    });
    const channel = await connection.createConfirmChannel();
    channel.on('error', () => {
      this.publisher = undefined;
    });
    channel.on('close', () => {
      this.publisher = undefined;
      this.consumerStarted = false;
    });
    await topology(channel);
    return channel;
  }
  async publish(event: DomainEvent): Promise<void> {
    const channel = await this.channel();
    await new Promise<void>((resolve, reject) =>
      channel.publish(
        EXCHANGE,
        event.type,
        Buffer.from(JSON.stringify(event)),
        {
          persistent: true,
          contentType: 'application/json',
          messageId: event.id,
        },
        (error) => (error ? reject(error) : resolve()),
      ),
    );
  }
  async consume(handler: (event: DomainEvent) => Promise<void>): Promise<void> {
    if (this.consumerStarted) return;
    const channel = await this.channel();
    await channel.prefetch(10);
    await channel.consume(
      QUEUE,
      (message) => {
        if (message)
          void this.handle(channel, message, handler).catch(() => undefined);
      },
      { noAck: false },
    );
    this.consumerStarted = true;
  }
  private async handle(
    channel: ConfirmChannel,
    message: ConsumeMessage,
    handler: (event: DomainEvent) => Promise<void>,
  ) {
    try {
      if (message.content.length > 1024 * 1024)
        throw new InvalidEventError('Event is too large');
      let event: DomainEvent;
      try {
        event = JSON.parse(message.content.toString('utf8'));
      } catch {
        throw new InvalidEventError('Invalid JSON');
      }
      await handler(event);
      channel.ack(message);
    } catch (error) {
      if (error instanceof InvalidEventError) {
        channel.reject(message, false);
        return;
      }
      const attempts = Number(message.properties.headers?.['x-retries'] ?? 0);
      if (attempts >= 5) {
        channel.reject(message, false);
        return;
      }
      try {
        await new Promise<void>((resolve, reject) =>
          channel.sendToQueue(
            RETRY,
            message.content,
            {
              persistent: true,
              contentType: 'application/json',
              messageId: message.properties.messageId,
              headers: { 'x-retries': attempts + 1 },
            },
            (failure) => (failure ? reject(failure) : resolve()),
          ),
        );
        channel.ack(message);
      } catch {
        if (!this.stopped) channel.nack(message, false, true);
      }
    }
  }
  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    await this.connection?.close().catch(() => undefined);
  }
}

/** Durable outbox rows remain pending until RabbitMQ publisher confirmation. */
export function relayLoop(
  bus: EventBus,
  flush: () => Promise<void>,
): () => void {
  let busy = false,
    stopped = false,
    lastWarning = 0;
  const tick = async () => {
    if (busy || stopped || !bus.enabled) return;
    busy = true;
    try {
      await flush();
    } catch {
      if (Date.now() - lastWarning > 30000) {
        Logger.warn('Event relay unavailable; pending events retained');
        lastWarning = Date.now();
      }
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => {
    void tick();
  }, 1000);
  timer.unref();
  void tick();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}

@Module({ imports: [ConfigModule], providers: [EventBus], exports: [EventBus] })
export class MessagingModule {}
