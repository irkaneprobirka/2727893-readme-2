import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { EventBus, relayLoop } from '@readme/shared-messaging';
import { UserRecord } from './user.schema';

@Injectable()
export class RegistrationRelay implements OnModuleInit, OnModuleDestroy {
  private stop?: () => void;
  constructor(
    @InjectModel(UserRecord.name) private readonly users: Model<UserRecord>,
    private readonly bus: EventBus,
  ) {}
  onModuleInit() {
    this.stop = relayLoop(this.bus, async () => {
      const users = await this.users
        .find({ registrationPending: { $ne: false } })
        .limit(20)
        .lean()
        .exec();
      for (const user of users) {
        await this.bus.publish({
          id: `user.registered:${user._id}`,
          type: 'user.registered',
          version: 1,
          occurredAt: user.createdAt.toISOString(),
          data: { id: user._id, email: user.email, name: user.name },
        });
        await this.users
          .updateOne(
            { _id: user._id },
            { $set: { registrationPending: false } },
          )
          .exec();
      }
    });
  }
  onModuleDestroy() {
    this.stop?.();
  }
}
