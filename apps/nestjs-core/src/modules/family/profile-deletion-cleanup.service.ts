import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { ProfileDeletion, Prisma } from '@prisma/client';
import {
  S3Client,
  ListObjectsV2Command,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { RoomServiceClient } from 'livekit-server-sdk';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { RedisService } from '../../shared/redis/redis.service';
import { EventsGateway } from '../events/events.gateway';
import { ChatService } from '../chat/chat.service';

export interface DeletionManifest {
  choreIds: string[];
  media: string[];
  calls: { callId: string; threadId: string }[];
  threadIds?: string[];
}

@Injectable()
export class ProfileDeletionCleanupService {
  private busy = false;
  private readonly logger = new Logger(ProfileDeletionCleanupService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly events: EventsGateway,
    private readonly chat: ChatService,
    private readonly config: ConfigService,
  ) {}

  @Interval(2000)
  async flush() {
    if (this.busy) return;
    this.busy = true;
    try {
      const [row] = await this.prisma.$queryRaw<ProfileDeletion[]>`
        UPDATE "ProfileDeletion" SET status = 'RUNNING', "attempts" = "attempts" + 1,
          "leaseUntil" = NOW() + INTERVAL '5 minutes'
        WHERE id = (SELECT id FROM "ProfileDeletion"
          WHERE status IN ('PENDING', 'RETRY', 'RUNNING') AND "nextAttemptAt" <= NOW()
          AND ("leaseUntil" IS NULL OR "leaseUntil" < NOW())
          ORDER BY "createdAt" FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`;
      if (row) await this.process(row);
    } catch {
      this.logger.warn('Profile cleanup pending; storage unavailable');
    } finally {
      this.busy = false;
    }
  }

  async process(row: ProfileDeletion) {
    const manifest = row.manifest as unknown as DeletionManifest;
    const steps = { ...(row.steps as Record<string, string>) };
    const update = (data: Prisma.ProfileDeletionUpdateManyMutationInput) =>
      this.prisma.profileDeletion.updateMany({
        where: { id: row.id, attempts: row.attempts, status: 'RUNNING' },
        data,
      });
    let step = 'realtime';
    let failedStep: string | undefined;
    try {
      const actions: [string, () => Promise<unknown>][] = [
        [
          'realtime',
          async () => {
            this.events.revokeProfile(row.userId);
            if (
              (await this.events.emitToFamily(
                row.familyId,
                'family_member_deleted',
                { userId: row.userId, deletionId: row.id },
              )) === false
            )
              throw new Error('REALTIME_PENDING');
          },
        ],
        ['sessions', () => this.purgeSessions(row.userId)],
        ['calls', () => this.purgeCalls(row, manifest)],
        [
          'chat',
          async () => {
            if (!manifest.threadIds) {
              manifest.threadIds = await this.chat.deletionThreadIds(
                row.userId,
                row.familyId,
                row.deleteFamily,
              );
              await update({
                manifest: manifest as unknown as Prisma.InputJsonValue,
              });
            }
            return this.chat.purgeDeletedProfile(
              row.userId,
              row.familyId,
              row.deleteFamily,
            );
          },
        ],
        ['media', () => this.purgeMedia(row, manifest)],
      ];
      for (const [name, action] of actions) {
        step = name;
        if (steps[name] === 'COMPLETED') continue;
        // Let in-flight REST requests and 15-minute presigned uploads expire before
        // the final sweep; authorization/session revocation already happened above.
        const safeAfter = new Date(+row.createdAt + 16 * 60000);
        if ((name === 'chat' || name === 'media') && safeAfter > new Date()) {
          if (failedStep) {
            step = failedStep;
            throw new Error('RETRY_REQUIRED');
          }
          await update({
            steps,
            status: 'RETRY',
            leaseUntil: null,
            nextAttemptAt: safeAfter,
            attempts: { decrement: 1 },
          });
          return;
        }
        if (name === 'media' && steps.chat !== 'COMPLETED') continue;
        try {
          const result = await action();
          steps[name] = 'COMPLETED';
          if (
            result &&
            typeof result === 'object' &&
            'review' in result &&
            result.review
          )
            steps[name] = 'REVIEW_REQUIRED';
        } catch {
          failedStep ??= name;
          steps[name] = 'RETRY';
        }
        await update({ steps, leaseUntil: new Date(Date.now() + 5 * 60000) });
      }
      if (failedStep) {
        step = failedStep;
        throw new Error('RETRY_REQUIRED');
      }
      const review = Object.values(steps).includes('REVIEW_REQUIRED');
      await update({
        status: review ? 'REVIEW_REQUIRED' : 'COMPLETED',
        completedAt: review ? null : new Date(),
        leaseUntil: null,
        lastError: null,
        ...(!review ? { manifest: {} } : {}),
      });
    } catch {
      await update({
        steps,
        status: row.attempts >= 10 ? 'FAILED' : 'RETRY',
        leaseUntil: null,
        nextAttemptAt: new Date(
          Date.now() +
            Math.min(3600000, 10000 * 2 ** Math.min(row.attempts, 8)),
        ),
        lastError: `${step.toUpperCase()}_FAILED`,
      });
      this.logger.warn(`Profile cleanup step ${step} pending retry`);
    }
  }

  async purgeSessions(userId: string) {
    const keys = [
      ...(await this.redis.keys(`jwt:public_key:${userId}:*`)),
      ...(await this.redis.keys(`jwt:session_meta:${userId}:*`)),
      `jwt:public_key:${userId}`,
      `jwt:session_meta:${userId}`,
      `presence:user:${userId}:sockets`,
    ];
    for (let i = 0; i < keys.length; i += 100)
      await this.redis.del(keys.slice(i, i + 100));
  }

  async purgeCalls(row: ProfileDeletion, manifest: DeletionManifest) {
    const activeId = await this.redis
      .get(`call:active:user:${row.userId}`)
      .catch(() => null);
    const callIds = new Set([
      ...(manifest.calls ?? []).map((c) => c.callId),
      ...(activeId ? [activeId] : []),
    ]);
    for (const callId of callIds) {
      const raw = await this.redis
        .get(`call:session:${callId}`)
        .catch(() => null);
      const savedCall = manifest.calls?.find((c) => c.callId === callId);
      if (!raw && !savedCall) continue;
      const call = raw
        ? JSON.parse(raw)
        : {
            familyId: row.familyId,
            roomName: savedCall!.threadId,
            callMode: savedCall!.threadId.startsWith('FAMILY_')
              ? 'GROUP'
              : 'DIRECT',
            callerId: row.userId,
            targetUserIds: [],
            participantUserIds: [],
          };
      if (call.familyId !== row.familyId) continue;
      const url = this.config.get<string>('LIVEKIT_URL');
      const key = this.config.get<string>('LIVEKIT_API_KEY');
      const secret = this.config.get<string>('LIVEKIT_API_SECRET');
      if (!url || !key || !secret) throw new Error('LIVEKIT_UNAVAILABLE');
      const rooms = new RoomServiceClient(
        url.replace(/^ws/, 'http'),
        key,
        secret,
      );
      const end = row.deleteFamily || call.callMode !== 'GROUP';
      try {
        await rooms.removeParticipant(call.roomName, row.userId, {
          revokeTokenTs: BigInt(Math.floor(Date.now() / 1000) + 1),
        });
      } catch (e) {
        if (
          (e as { status?: number }).status !== 404 &&
          (e as { code?: string }).code !== 'not_found'
        )
          throw e;
      }
      if (end) {
        try {
          await rooms.deleteRoom(call.roomName);
        } catch (e) {
          if (
            (e as { status?: number }).status !== 404 &&
            (e as { code?: string }).code !== 'not_found'
          )
            throw e;
        }
      }
      const users: string[] = [
        ...new Set<string>([
          call.callerId,
          ...(call.targetUserIds ?? []),
          ...(call.participantUserIds ?? []),
        ]),
      ];
      if (end) {
        await this.prisma.callLog.updateMany({
          where: { callId, endedAt: null },
          data: {
            endedAt: new Date(),
            status: 'ENDED',
            endReason: 'PROFILE_DELETED',
          },
        });
        this.events.emitToFamily(row.familyId, 'call_ended', {
          callId,
          reason: 'PROFILE_DELETED',
        });
        await this.redis.del([
          `call:session:${callId}`,
          `call:room:${call.roomName}`,
          `call:accepted:${callId}`,
          `call:participants:${callId}`,
        ]);
        for (const id of users) {
          // Never clear a lock belonging to a newer call.
          await this.redis
            .getClient()
            .eval(
              'if redis.call("GET",KEYS[1]) == ARGV[1] then return redis.call("DEL",KEYS[1]) end return 0',
              1,
              `call:active:user:${id}`,
              callId,
            );
        }
      } else {
        call.targetUserIds = (call.targetUserIds ?? []).filter(
          (id: string) => id !== row.userId,
        );
        call.participantUserIds = (call.participantUserIds ?? []).filter(
          (id: string) => id !== row.userId,
        );
        if (call.callerId === row.userId) {
          call.callerName = 'Thành viên đã xóa';
          delete call.callerAvatarUrl;
        }
        // Compare raw value so concurrent signaling/heartbeats are never overwritten.
        const saved =
          !raw ||
          (await this.redis
            .getClient()
            .eval(
              'if redis.call("GET",KEYS[1]) == ARGV[1] then local ttl=redis.call("PTTL",KEYS[1]); if ttl>0 then redis.call("SET",KEYS[1],ARGV[2],"PX",ttl); return 1 end end return 0',
              1,
              `call:session:${callId}`,
              raw,
              JSON.stringify(call),
            ));
        if (!saved) throw new Error('CALL_CHANGED_RETRY');
        await this.redis.removeSetMember(
          `call:participants:${callId}`,
          row.userId,
        );
        await this.redis
          .getClient()
          .eval(
            'if redis.call("GET",KEYS[1]) == ARGV[1] then return redis.call("DEL",KEYS[1]) end return 0',
            1,
            `call:active:user:${row.userId}`,
            callId,
          );
        this.events.emitToFamily(row.familyId, 'call_participant_left', {
          callId,
          userId: row.userId,
        });
      }
    }
  }

  async purgeMedia(row: ProfileDeletion, manifest: DeletionManifest) {
    const bucket = this.config.get<string>('CLOUD_BUCKET_NAME');
    if (!bucket) throw new Error('S3_UNAVAILABLE');
    // If DynamoDB is unavailable, retry instead of deleting an attachment that
    // might still be part of the remaining family's shared history.
    const chatReferences = await this.chat.mediaReferences(row.familyId);
    const s3 = new S3Client({
      region: this.config.get<string>('CLOUD_REGION', 'ap-southeast-1'),
      credentials: {
        accessKeyId: this.config.get<string>('CLOUD_ACCESS_KEY_ID', ''),
        secretAccessKey: this.config.get<string>('CLOUD_SECRET_ACCESS_KEY', ''),
      },
    });
    const prefixes = [
      `avatars/users/${row.userId}/`,
      `chores/users/${row.userId}/`,
      ...(manifest.choreIds ?? []).map((id) => `avatars/chores/${id}/`),
      ...(manifest.threadIds ?? []).map((id) => `chat/threads/${id}/`),
    ];
    const cdn = this.config.get<string>('CLOUDFRONT_URL');
    let review = false;
    for (const value of manifest.media ?? []) {
      try {
        const url = new URL(value);
        const owned =
          url.hostname === `${bucket}.s3.amazonaws.com` ||
          url.hostname.startsWith(`${bucket}.s3.`) ||
          (cdn && url.origin === new URL(cdn).origin);
        const key = decodeURIComponent(url.pathname).replace(/^\//, '');
        // Foreign URLs/shared assets are retained. Legacy bucket objects without
        // a provable ownership prefix require an operator review, never a guess.
        if (
          owned &&
          !prefixes.some((prefix) => key.startsWith(prefix)) &&
          !key.startsWith('achievement/')
        )
          review = true;
      } catch {
        review = true;
      }
    }
    try {
      for (const prefix of prefixes) {
        let cursor: string | undefined;
        do {
          const batch = await s3.send(
            new ListObjectsV2Command({
              Bucket: bucket,
              Prefix: prefix,
              ContinuationToken: cursor,
              MaxKeys: 100,
            }),
          );
          for (const file of batch.Contents ?? []) {
            const key = file.Key;
            if (!key?.startsWith(prefix)) continue;
            const suffix = `/${key}`;
            if (chatReferences.some((path) => path.includes(suffix))) continue;
            const referenced = await Promise.all([
              this.prisma.user.count({
                where: { avatarUrl: { contains: suffix } },
              }),
              this.prisma.assignedChore.count({
                where: {
                  OR: [
                    { imageUrl: { contains: suffix } },
                    { proofImageUrl: { contains: suffix } },
                  ],
                },
              }),
              this.prisma.shopItem.count({
                where: { imageUrl: { contains: suffix } },
              }),
            ]);
            if (referenced.some(Boolean)) continue;
            await s3.send(
              new DeleteObjectCommand({ Bucket: bucket, Key: key }),
            );
          }
          cursor = batch.IsTruncated ? batch.NextContinuationToken : undefined;
        } while (cursor);
      }
    } finally {
      s3.destroy();
    }
    return { review };
  }
}
