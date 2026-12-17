import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AssignedChore, Prisma } from '@prisma/client';
import {
  CHORE_REMINDER_GAP,
  nextAwake,
  resetChoreReminders,
} from '@findkids/ts-types';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { PushService } from './push.service';

@Injectable()
export class ChoreOverdueProcessor implements OnModuleInit {
  private readonly logger = new Logger(ChoreOverdueProcessor.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    if (this.config.get('CHORE_OVERDUE_ENABLED') === 'true') {
      this.logger.log('Chore overdue reminders and penalties are enabled.');
    } else {
      this.logger.warn(
        'Chore overdue reminders and penalties are DISABLED. Set CHORE_OVERDUE_ENABLED=true in the worker environment to enable processing.',
      );
    }
  }

  async process(id: string, version: number, now = new Date()) {
    if (this.config.get('CHORE_OVERDUE_ENABLED') !== 'true') return;
    // Keep the row locked through delivery acknowledgement. A concurrent edit/submission
    // waits, then its CAS detects the changed revision. Send failure rolls back the count.
    // The transaction timeout bounds this lock; a provider acknowledgement followed by a
    // database failure can still duplicate a push, never a debit.
    await this.prisma.$transaction(
      async (tx) => {
        const seed = await tx.assignedChore.findUnique({
          where: { id },
          select: { baseChoreId: true },
        });
        if (seed?.baseChoreId) {
          // Same lock order as series edits: recurrence lock, chore, then balance.
          const locks = await tx.$queryRaw<
            { locked: boolean }[]
          >`SELECT pg_try_advisory_xact_lock(18492, 73001) AS locked`;
          if (!locks[0]?.locked) return;
        }
        const locked = await tx.$queryRaw<
          AssignedChore[]
        >`SELECT * FROM "AssignedChore" WHERE id = ${id} FOR UPDATE SKIP LOCKED`;
        const chore = locked[0];
        if (
          !chore ||
          chore.penaltyVersion !== version ||
          !chore.penaltyEnabled ||
          chore.penalizedAt ||
          !['PENDING', 'REJECTED'].includes(chore.status)
        )
          return;
        if (Array.isArray(chore.repeatSchedule) && chore.repeatSchedule.length)
          return;
        if (
          chore.submissionProcessingUntil &&
          chore.submissionProcessingUntil > now
        )
          return;
        if (chore.nextReminderAt && chore.nextReminderAt > now) return;
        const due = chore.retryDueDate ?? chore.dueDate;
        if (!chore.nextReminderAt) {
          await tx.assignedChore.update({
            where: { id },
            data: resetChoreReminders(
              due,
              chore.timeOfDay,
              true,
              now,
              !!chore.retryDueDate,
            ),
          });
          return;
        }
        if (chore.reminderCount < 3) {
          const awake = nextAwake(now);
          if (awake > now) {
            await tx.assignedChore.update({
              where: { id },
              data: { nextReminderAt: awake },
            });
            return;
          }
          const sequence = chore.reminderCount + 1;
          const penaltyAt = new Date(
            Math.max(
              chore.penaltyEligibleAt?.getTime() ?? due.getTime(),
              now.getTime() + (4 - sequence) * CHORE_REMINDER_GAP,
            ),
          );
          const eventId = `chore-reminder-${id}-${version}-${sequence}`;
          const deadline = penaltyAt.toLocaleString('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
          });
          const outcome = await this.push
            .sendPushNotification({
              userId: chore.kidId,
              title: `Nhắc nhiệm vụ (${sequence}/3)`,
              body: `Bé chưa nộp "${chore.title}". Hãy nộp trước ${deadline} để tránh bị trừ tối đa ${chore.starsReward} sao (không vượt số dư).`,
              template: {
                key: 'CHORE_OVERDUE_REMINDER',
                params: {
                  task: chore.title,
                  sequence,
                  deadline,
                  stars: chore.starsReward,
                },
              },
              data: {
                type: 'CHORE_OVERDUE_REMINDER',
                choreId: id,
                eventId,
                sequence: String(sequence),
                penaltyAt: penaltyAt.toISOString(),
              },
            })
            .catch(() => ({ accepted: false, reason: 'PROVIDER_ERROR' }));
          if (!outcome.accepted) {
            if (!chore.notificationBlockedAt)
              await this.notice(
                tx,
                chore,
                `blocked-${version}`,
                chore.parentId,
                'CHORE_PENALTY_PAUSED',
                `Chưa thể gửi đủ ba lần nhắc cho nhiệm vụ "${chore.title}". Tạm hoãn phạt.`,
                now,
              );
            await tx.assignedChore.update({
              where: { id },
              data: {
                notificationBlockedAt: chore.notificationBlockedAt ?? now,
                nextReminderAt: nextAwake(new Date(now.getTime() + 3600000)),
              },
            });
            return;
          }
          const acceptedAt = new Date(Math.max(Date.now(), now.getTime()));
          const actualPenaltyAt = new Date(
            Math.max(
              penaltyAt.getTime(),
              acceptedAt.getTime() + (4 - sequence) * CHORE_REMINDER_GAP,
            ),
          );
          await tx.choreReminderDelivery.create({
            data: { choreId: id, version, sequence, acceptedAt },
          });
          await this.notice(
            tx,
            chore,
            `reminded-${version}-${sequence}`,
            chore.kidId,
            'CHORE_REMINDER_RECORDED',
            '',
            acceptedAt,
          );
          await tx.assignedChore.update({
            where: { id },
            data: {
              reminderCount: sequence,
              lastReminderAt: acceptedAt,
              notificationBlockedAt: null,
              penaltyEligibleAt: actualPenaltyAt,
              nextReminderAt:
                sequence < 3
                  ? nextAwake(
                      new Date(acceptedAt.getTime() + CHORE_REMINDER_GAP),
                    )
                  : actualPenaltyAt,
            },
          });
          return;
        }
        if (
          !chore.penaltyEligibleAt ||
          chore.penaltyEligibleAt > now ||
          !chore.lastReminderAt ||
          chore.lastReminderAt.getTime() + CHORE_REMINDER_GAP > now.getTime()
        )
          return;
        const deliveries = await tx.choreReminderDelivery.count({
          where: { choreId: id, version },
        });
        if (deliveries !== 3) return;
        const users = await tx.$queryRaw<
          { starBalance: number }[]
        >`SELECT "starBalance" FROM "User" WHERE id = ${chore.kidId} AND "familyId" = ${chore.familyId} FOR UPDATE`;
        if (!users[0]) return;
        const actual = Math.min(
          chore.starsReward,
          Math.max(0, users[0].starBalance),
        );
        await tx.assignedChore.update({
          where: { id },
          data: {
            status: 'EXPIRED',
            penalizedAt: now,
            penaltyPlanned: chore.starsReward,
            penaltyActual: actual,
            nextReminderAt: null,
            submissionProcessingUntil: null,
          },
        });
        if (actual > 0) {
          await tx.user.update({
            where: { id: chore.kidId },
            data: { starBalance: { decrement: actual } },
          });
          await tx.transaction.create({
            data: {
              familyId: chore.familyId,
              userId: chore.kidId,
              type: 'PENALTY',
              amount: -actual,
              referenceId: id,
              description: `Chưa hoàn thành: ${chore.title}. Mức phạt ${chore.starsReward}, thực trừ ${actual} sao; không thu bù.`,
            },
          });
        }
        for (const userId of [chore.kidId, chore.parentId])
          await this.notice(
            tx,
            chore,
            `penalty-${userId}`,
            userId,
            'CHORE_EXPIRED',
            `Nhiệm vụ "${chore.title}" đã kết thúc. Mức phạt ${chore.starsReward} sao, thực trừ ${actual} sao; không thu bù.`,
            now,
            actual,
          );
      },
      { timeout: 20000, maxWait: 2000 },
    );
  }

  private async notice(
    tx: Prisma.TransactionClient,
    chore: AssignedChore,
    key: string,
    userId: string,
    type: string,
    body: string,
    now: Date,
    actual = 0,
  ) {
    const realtimeId = `${chore.id}-realtime-${chore.penaltyVersion}-${type === 'CHORE_EXPIRED' ? 'expired' : key}`;
    if (type !== 'CHORE_REMINDER_RECORDED') {
      // Separate durable delivery channels: socket is due immediately even if
      // push must wait until morning or Redis enqueue fails.
      await tx.choreOverdueNotice.upsert({
        where: { id: realtimeId },
        update: {},
        create: {
          id: realtimeId,
          familyId: chore.familyId,
          userId: chore.kidId,
          notBefore: now,
          payload: {
            type: 'CHORE_REALTIME_UPDATED',
            eventType: type,
            choreId: chore.id,
            kidId: chore.kidId,
            penaltyVersion: chore.penaltyVersion,
          },
        },
      });
    }
    await tx.choreOverdueNotice.upsert({
      where: { id: `${chore.id}-${key}` },
      update: {},
      create: {
        id: `${chore.id}-${key}`,
        familyId: chore.familyId,
        userId,
        notBefore: type === 'CHORE_REMINDER_RECORDED' ? now : nextAwake(now),
        payload: {
          choreId: chore.id,
          kidId: chore.kidId,
          ...(type !== 'CHORE_REMINDER_RECORDED'
            ? { realtimeEventId: realtimeId }
            : {}),
          type,
          title: chore.title,
          body,
          penaltyPlanned: chore.starsReward,
          penaltyActual: actual,
          penaltyVersion: chore.penaltyVersion,
        },
      },
    });
  }
}
