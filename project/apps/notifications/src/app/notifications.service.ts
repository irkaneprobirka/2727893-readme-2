import {
  ConflictException,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { isEmail, isUUID } from 'class-validator';
import {
  DomainEvent,
  EventBus,
  InvalidEventError,
  relayLoop,
} from '@readme/shared-messaging';
import { NotificationsRepository } from './notifications.repository';
import { Mailer } from './mailer';

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private stop?: () => void;
  constructor(
    private readonly repository: NotificationsRepository,
    private readonly mailer: Mailer,
    private readonly bus: EventBus,
  ) {}
  onModuleInit() {
    this.stop = relayLoop(this.bus, () =>
      this.bus.consume((event) => this.ingest(event)),
    );
  }
  onModuleDestroy() {
    this.stop?.();
  }
  async ingest(event: DomainEvent): Promise<void> {
    if (
      !event ||
      !['user.registered', 'post.changed'].includes(event.type) ||
      typeof event.id !== 'string' ||
      event.id.length > 200 ||
      !Number.isInteger(event.version) ||
      event.version < 1 ||
      !event.data ||
      typeof event.data !== 'object'
    )
      throw new InvalidEventError('Invalid event envelope');
    const data = event.data;
    if (!isUUID(data.id)) throw new InvalidEventError('Invalid resource ID');
    if (event.type === 'user.registered') {
      if (
        typeof data.email !== 'string' ||
        !isEmail(data.email) ||
        typeof data.name !== 'string' ||
        data.name.length > 50
      )
        throw new InvalidEventError('Invalid subscriber');
      await this.repository.user({
        _id: data.id as string,
        email: data.email,
        name: data.name,
      });
    } else {
      if (
        !['published', 'draft', 'deleted'].includes(String(data.status)) ||
        typeof data.title !== 'string' ||
        typeof data.url !== 'string' ||
        !/^https?:\/\//u.test(data.url)
      )
        throw new InvalidEventError('Invalid publication');
      await this.repository.publication({
        _id: data.id as string,
        title: data.title,
        url: data.url,
        status: String(data.status),
        version: event.version,
      });
    }
  }
  async dispatch() {
    const owner = await this.repository.lock();
    if (!owner)
      throw new ConflictException('A digest is already being dispatched');
    let sent = 0;
    try {
      const posts = await this.repository.publications();
      for (const user of await this.repository.users()) {
        const delivered = await this.repository.delivered(user._id);
        const pending = posts.filter((post) => !delivered.has(post._id));
        if (pending.length) {
          await this.mailer.digest(user, pending);
          await this.repository.markDelivered(user._id, pending);
          sent++;
        }
        await this.repository.renew(owner);
      }
      return { sent };
    } finally {
      await this.repository.unlock(owner);
    }
  }
}
