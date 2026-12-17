import {
  Controller,
  HttpCode,
  Logger,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { RoomServiceClient, WebhookReceiver } from 'livekit-server-sdk';

import { PrismaService } from '../../shared/prisma/prisma.service';
import { RedisService } from '../../shared/redis/redis.service';

interface StoredCallSession {
  callId: string;
  roomName: string;
  callerId: string;
  targetUserIds: string[];
  participantUserIds?: string[];
  connectedAt?: string;
}

@Controller('webhooks/livekit')
export class CallWebhookController {
  private readonly logger = new Logger(CallWebhookController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Post()
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>) {
    const apiKey = this.config.get<string>('LIVEKIT_API_KEY');
    const apiSecret = this.config.get<string>('LIVEKIT_API_SECRET');
    const body = req.rawBody?.toString('utf8');
    if (!apiKey || !apiSecret || !body) {
      throw new UnauthorizedException('LiveKit webhook chưa được cấu hình');
    }

    try {
      const event = await new WebhookReceiver(apiKey, apiSecret).receive(
        body,
        req.headers.authorization,
      );
      const roomName = event.room?.name;
      if (!roomName) return { received: true };
      if (event.event === 'participant_joined' && event.participant?.identity) {
        const id = event.participant.identity;
        const current = await this.prisma.user.findUnique({
          where: { id },
          select: { id: true },
        });
        if (!current) {
          const url = this.config.get<string>('LIVEKIT_URL');
          if (!url) throw new Error('LIVEKIT_UNAVAILABLE');
          await new RoomServiceClient(
            url.replace(/^ws/, 'http'),
            apiKey,
            apiSecret,
          ).removeParticipant(roomName, id, {
            revokeTokenTs: BigInt(Math.floor(Date.now() / 1000) + 1),
          });
          return { received: true };
        }
      }
      const callId = await this.redis.get(`call:room:${roomName}`);
      if (!callId) return { received: true };

      if (event.event === 'participant_joined' && event.participant?.identity) {
        await this.handleParticipantJoined(callId, event.participant.identity);
      } else if (
        ['participant_left', 'participant_connection_aborted'].includes(
          event.event,
        ) &&
        event.participant?.identity
      ) {
        await this.handleParticipantLeft(callId, event.participant.identity);
      } else if (event.event === 'room_finished') {
        await this.finishCall(callId, roomName, 'LIVEKIT_ROOM_FINISHED');
      }
      return { received: true };
    } catch (error) {
      this.logger.warn(
        `Rejected LiveKit webhook: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new UnauthorizedException('LiveKit webhook không hợp lệ');
    }
  }

  private async handleParticipantJoined(callId: string, userId: string) {
    await this.redis.addSetMember(`call:participants:${callId}`, userId, 90);
    const participantUserIds = await this.redis.getSetMembers(
      `call:participants:${callId}`,
    );
    await this.prisma.callLog.updateMany({
      where: { callId, endedAt: null },
      data: { participantUserIds, status: 'CONNECTED' },
    });
  }

  private async handleParticipantLeft(callId: string, userId: string) {
    await this.redis.removeSetMember(`call:participants:${callId}`, userId);
    await this.redis.del(`call:active:user:${userId}`);
    const participantUserIds = await this.redis.getSetMembers(
      `call:participants:${callId}`,
    );
    await this.prisma.callLog.updateMany({
      where: { callId, endedAt: null },
      data: { participantUserIds },
    });
    if (participantUserIds.length === 0) {
      const raw = await this.redis.get(`call:session:${callId}`);
      const call = raw ? (JSON.parse(raw) as StoredCallSession) : null;
      await this.finishCall(callId, call?.roomName, 'LAST_PARTICIPANT_LEFT');
    }
  }

  private async finishCall(callId: string, roomName?: string, reason?: string) {
    const raw = await this.redis.get(`call:session:${callId}`);
    const call = raw ? (JSON.parse(raw) as StoredCallSession) : null;
    const endedAt = new Date();
    const connectedAt = call?.connectedAt ? new Date(call.connectedAt) : null;
    await this.prisma.callLog.updateMany({
      where: { callId, endedAt: null },
      data: {
        status: 'ENDED',
        endedAt,
        endReason: reason,
        durationSeconds: connectedAt
          ? Math.max(
              0,
              Math.floor((endedAt.getTime() - connectedAt.getTime()) / 1000),
            )
          : 0,
      },
    });
    await this.redis.del([
      `call:session:${callId}`,
      `call:accepted:${callId}`,
      `call:participants:${callId}`,
      ...(roomName ? [`call:room:${roomName}`] : []),
      ...(call
        ? [call.callerId, ...call.targetUserIds].map(
            (userId) => `call:active:user:${userId}`,
          )
        : []),
    ]);
  }
}
