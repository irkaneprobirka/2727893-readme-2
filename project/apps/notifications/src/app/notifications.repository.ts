import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'node:crypto';
import {
  Delivery,
  DigestLock,
  Publication,
  Subscriber,
} from './notification.schemas';

@Injectable()
export class NotificationsRepository {
  constructor(
    @InjectModel(Subscriber.name)
    private readonly subscribers: Model<Subscriber>,
    @InjectModel(Publication.name) private readonly posts: Model<Publication>,
    @InjectModel(Delivery.name) private readonly deliveries: Model<Delivery>,
    @InjectModel(DigestLock.name) private readonly locks: Model<DigestLock>,
  ) {}
  async user(data: Subscriber): Promise<void> {
    await this.subscribers
      .updateOne({ _id: data._id }, { $set: data }, { upsert: true })
      .exec();
  }
  async publication(data: Publication): Promise<void> {
    try {
      await this.posts
        .updateOne(
          {
            _id: data._id,
            $or: [
              { version: { $lt: data.version } },
              { version: { $exists: false } },
            ],
          },
          { $set: data },
          { upsert: true },
        )
        .exec();
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  async users() {
    return this.subscribers.find().lean().exec();
  }
  async publications() {
    return this.posts
      .find({ status: 'published' })
      .sort({ version: 1 })
      .lean()
      .exec();
  }
  async delivered(userId: string): Promise<Set<string>> {
    return new Set(
      (await this.deliveries.find({ userId }).lean().exec()).map(
        (item) => item.postId,
      ),
    );
  }
  async markDelivered(userId: string, posts: Publication[]): Promise<void> {
    if (!posts.length) return;
    await this.deliveries.bulkWrite(
      posts.map((post) => ({
        updateOne: {
          filter: { _id: `${userId}:${post._id}` },
          update: {
            $setOnInsert: { userId, postId: post._id, sentAt: new Date() },
          },
          upsert: true,
        },
      })),
    );
  }
  async lock(): Promise<string | null> {
    const owner = randomUUID();
    try {
      await this.locks
        .findOneAndUpdate(
          { _id: 'digest', until: { $lte: new Date() } },
          { $set: { owner, until: new Date(Date.now() + 300000) } },
          { upsert: true },
        )
        .exec();
      return owner;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return null;
      throw error;
    }
  }
  async renew(owner: string): Promise<void> {
    await this.locks
      .updateOne(
        { _id: 'digest', owner },
        { $set: { until: new Date(Date.now() + 300000) } },
      )
      .exec();
  }
  async unlock(owner: string): Promise<void> {
    await this.locks
      .updateOne(
        { _id: 'digest', owner },
        { $set: { until: new Date(0), owner: '' } },
      )
      .exec();
  }
}
