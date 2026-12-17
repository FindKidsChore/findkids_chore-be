import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { nextAwake } from '@findkids/ts-types';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { NotificationService } from '../notifications/notification.service';

@Injectable()
export class ChoreOverdueNoticesService {
  private readonly logger = new Logger(ChoreOverdueNoticesService.name);
  private flushing = false;
  private realtimeFlushing = false;
  private readonly realtimeTypes = [
    { payload: { path: ['type'], equals: 'CHORE_REALTIME_UPDATED' } },
    { payload: { path: ['type'], equals: 'CHORE_REMINDER_RECORDED' } },
  ];
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
    private readonly notifications: NotificationService,
  ) {}

  @Interval(1000)
  async flushRealtime() {
    if (this.realtimeFlushing) return;
    this.realtimeFlushing = true;
    try {
      const rows = await this.prisma.choreOverdueNotice.findMany({
        where: {
          deliveredAt: null,
          notBefore: { lte: new Date() },
          OR: this.realtimeTypes,
        },
        orderBy: { notBefore: 'asc' },
        take: 100,
      });
      for (const row of rows) {
        try {
          const p = row.payload as Record<string, string | number>;
          const source = await this.prisma.assignedChore.findFirst({
            where: { id: String(p.choreId), familyId: row.familyId },
            select: { id: true },
          });
          if (!source) {
            await this.prisma.choreOverdueNotice.updateMany({
              where: { id: row.id },
              data: { deliveredAt: new Date() },
            });
            continue;
          }
          if (
            (await this.events.emitToFamily(row.familyId, 'chore_updated', {
              id: p.choreId,
              kidId: p.kidId,
              eventId: row.id,
              status: p.eventType === 'CHORE_EXPIRED' ? 'EXPIRED' : undefined,
            })) === false
          )
            throw new Error('REALTIME_PENDING');
          await this.prisma.choreOverdueNotice.update({
            where: { id: row.id },
            data: { deliveredAt: new Date() },
          });
        } catch {
          this.logger.warn('Overdue realtime update pending retry');
        }
      }
    } finally {
      this.realtimeFlushing = false;
    }
  }

  @Interval(10000)
  async flush() {
    if (this.flushing) return;
    this.flushing = true;
    try {
      const rows = await this.prisma.choreOverdueNotice.findMany({
        where: {
          deliveredAt: null,
          notBefore: { lte: new Date() },
          NOT: { OR: this.realtimeTypes },
        },
        orderBy: { notBefore: 'asc' },
        take: 50,
      });
      for (const row of rows) {
        try {
          const p = row.payload as Record<string, string | number>;
          const now = new Date();
          const source = await this.prisma.assignedChore.findFirst({
            where: { id: String(p.choreId), familyId: row.familyId },
            select: { id: true },
          });
          if (!source) {
            await this.prisma.choreOverdueNotice.updateMany({
              where: { id: row.id },
              data: { deliveredAt: now },
            });
            continue;
          }
          // Legacy rows without a separate realtime entry are also emitted
          // before push processing. Duplicate delivery only invalidates caches.
          if (!p.realtimeEventId) {
            this.events.emitToFamily(row.familyId, 'chore_updated', {
              id: p.choreId,
              kidId: p.kidId,
              eventId: row.id,
              status:
                (p.eventType ?? p.type) === 'CHORE_EXPIRED'
                  ? 'EXPIRED'
                  : undefined,
            });
          }
          const awake = nextAwake(now);
          if (awake > now) {
            await this.prisma.choreOverdueNotice.update({
              where: { id: row.id },
              data: { notBefore: awake },
            });
            continue;
          }
          if (p.type === 'CHORE_PENALTY_PAUSED') {
            const chore = await this.prisma.assignedChore.findFirst({
              where: { id: String(p.choreId), familyId: row.familyId },
            });
            if (
              !chore?.notificationBlockedAt ||
              chore.penaltyVersion !== Number(p.penaltyVersion) ||
              !chore.penaltyEnabled ||
              !['PENDING', 'REJECTED'].includes(chore.status)
            ) {
              await this.prisma.choreOverdueNotice.update({
                where: { id: row.id },
                data: { deliveredAt: now },
              });
              continue;
            }
          }
          if (p.type !== 'CHORE_REMINDER_RECORDED')
            await this.notifications.queuePush(
              {
                userId: row.userId,
                title: String(p.title),
                body: String(p.body),
                template: {
                  key: String(p.type),
                  params: {
                    task: String(p.title),
                    planned: Number(p.penaltyPlanned),
                    actual: Number(p.penaltyActual),
                  },
                },
                data: {
                  choreId: String(p.choreId),
                  type: String(p.type),
                  eventId: row.id,
                },
              },
              `overdue-notice-${row.id}`,
            );
          await this.prisma.choreOverdueNotice.update({
            where: { id: row.id },
            data: { deliveredAt: now },
          });
        } catch {
          await this.prisma.choreOverdueNotice.update({
            where: { id: row.id },
            data: {
              attempts: { increment: 1 },
              notBefore: new Date(
                Date.now() +
                  Math.min(3600000, 10000 * 2 ** Math.min(row.attempts, 8)),
              ),
            },
          });
          this.logger.warn('Overdue notice pending retry');
        }
      }
    } finally {
      this.flushing = false;
    }
  }
}
