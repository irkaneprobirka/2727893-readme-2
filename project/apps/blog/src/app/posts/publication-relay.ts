import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EventBus, relayLoop } from '@readme/shared-messaging';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PublicationRelay implements OnModuleInit, OnModuleDestroy {
  private stop?: () => void;
  constructor(
    private readonly prisma: PrismaService,
    private readonly bus: EventBus,
  ) {}
  onModuleInit() {
    this.stop = relayLoop(this.bus, async () => {
      const events = await this.prisma.outboxEvent.findMany({
        where: { sentAt: null },
        orderBy: { id: 'asc' },
        take: 20,
      });
      for (const event of events) {
        await this.bus.publish({
          id: `post.changed:${event.id}`,
          type: 'post.changed',
          version: event.id,
          occurredAt: event.createdAt.toISOString(),
          data: event.payload as Record<string, unknown>,
        });
        await this.prisma.outboxEvent.update({
          where: { id: event.id },
          data: { sentAt: new Date() },
        });
      }
    });
  }
  onModuleDestroy() {
    this.stop?.();
  }
}
