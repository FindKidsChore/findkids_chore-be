import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import {
  ForbiddenException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../shared/redis/redis.service';
import { NotificationService } from '../notifications/notification.service';
import { Interval } from '@nestjs/schedule';

type CallType = 'AUDIO' | 'VIDEO';
type CallStatus = 'RINGING' | 'CONNECTED';
type CallMode = 'DIRECT' | 'GROUP';

interface CallSignalPayload {
  callId: string;
  threadId: string;
  roomName: string;
  callType: CallType;
  callMode?: CallMode;
}

interface ActiveCallRecord extends CallSignalPayload {
  callMode: CallMode;
  callerId: string;
  callerName: string;
  callerAvatarUrl?: string;
  familyId: string;
  targetUserIds: string[];
  participantUserIds: string[];
  rejectedUserIds: string[];
  status: CallStatus;
  createdAt: string;
  lastHeartbeatAt?: string;
  connectedAt?: string;
}

const CALL_TTL_SECONDS = 120;
const CONNECTED_CALL_TTL_SECONDS = 90;

/**
 * Gateway quản lý kết nối WebSocket cho toàn bộ hệ thống FINDKIDS CHORE.
 * Đóng vai trò là Real-time Engine, xử lý Chat gia đình và Tracking vị trí GPS.
 * Sử dụng kiến trúc Event-Driven kết hợp với Socket.io Rooms để cô lập dữ liệu.
 */
@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class EventsGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(EventsGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly notificationService: NotificationService,
  ) {}

  /**
   * Callback vòng đời: Được gọi ngay khi WebSocket Server khởi tạo thành công.
   */
  afterInit() {
    this.logger.log('Socket.io Gateway Initialized');
  }

  /**
   * Xử lý khi có Client kết nối tới WebSocket Server.
   * Tại đây thực hiện xác thực (Authentication) và cấp quyền truy cập vào Room gia đình.
   * Nếu xác thực thất bại, kết nối sẽ bị ngắt lập tức để bảo mật.
   *
   * @param client Socket client vừa kết nối
   */
  async handleConnection(client: Socket) {
    try {
      // 1. Trích xuất Token (Hỗ trợ cả Auth Handshake của socket.io và Header chuẩn)
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers?.authorization?.split(' ')[1];

      if (!token) {
        throw new UnauthorizedException('UNAUTHORIZED_TOKEN_MISSING');
      }

      // 2. Bóc tách token để lấy userId
      const decoded = this.jwtService.decode(token);
      if (!decoded || !decoded.sub) {
        throw new UnauthorizedException('INVALID_TOKEN_PAYLOAD');
      }

      // 3. Lấy Public Key của phiên làm việc từ Redis
      const redisKey = decoded.sid
        ? `jwt:public_key:${decoded.sub}:${decoded.sid}`
        : `jwt:public_key:${decoded.sub}`;
      const publicKey = await this.redisService.get(redisKey);
      if (!publicKey) {
        throw new UnauthorizedException('SESSION_EXPIRED_OR_KEY_NOT_FOUND');
      }

      // 4. Xác thực JWT Token bằng Public Key RSA 256
      const payload = this.jwtService.verify(token, {
        secret: publicKey,
        algorithms: ['RS256'],
      });

      // 5. Gắn user vào client socket để truy xuất sau này
      const current = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { familyId: true, role: true },
      });
      if (!current) throw new UnauthorizedException();
      client.data.user = {
        ...payload,
        familyId: current.familyId,
        role: current.role,
      };
      const familyId = current.familyId;
      const userId = payload.sub;
      client.use((_packet, next) => {
        void this.socketAuthorized(client)
          .then((valid) => {
            if (valid) next();
            else {
              client.emit('session_revoked', { userId });
              client.disconnect(true);
              next(new Error('UNAUTHORIZED'));
            }
          })
          .catch(() => {
            client.disconnect(true);
            next(new Error('UNAUTHORIZED'));
          });
      });

      // 6. Ghi nhận trạng thái Online vào Redis (Socket Presence)
      await this.redisService.setPresence(userId, client.id);

      // 7. Chia Room
      // - Room gia đình chung (Giữ nguyên logic cũ để tương thích với các module khác)
      if (familyId) {
        client.join(familyId);

        // Room riêng cho Thread Chat
        client.join(this.chatRooms(`FAMILY_${familyId}`)[0]);
        this.logger.log(`Client ${client.id} joined family rooms ${familyId}`);
      }

      // - Room cá nhân (để nhận direct messages hoặc notifications)
      if (userId) {
        client.join(`USER#${userId}`);
      }
      // Close the handshake/delete race after joining the rooms.
      if (!(await this.socketAuthorized(client)))
        throw new UnauthorizedException();

      this.logger.log(`Client connected: ${client.id} (User: ${userId})`);
    } catch (error: any) {
      this.logger.error(`Connection rejected: ${error.message}`);
      client.disconnect();
    }
  }

  /**
   * Xử lý khi Client ngắt kết nối (Đóng app, mất mạng, vv).
   * Tiến hành xóa trạng thái Online của người dùng khỏi hệ thống Redis Presence.
   *
   * @param client Socket client vừa ngắt kết nối
   */
  async handleDisconnect(client: Socket) {
    const user = client.data?.user;
    if (user && user.sub) {
      await this.redisService.removePresence(user.sub, client.id);
    }
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  private async socketAuthorized(client: Socket) {
    const user = client.data.user;
    if (!user?.sub || (user.exp && user.exp * 1000 <= Date.now())) return false;
    const [current, key] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: user.sub },
        select: { familyId: true },
      }),
      this.redisService.get(
        user.sid
          ? `jwt:public_key:${user.sub}:${user.sid}`
          : `jwt:public_key:${user.sub}`,
      ),
    ]);
    return !!current && !!key && current.familyId === user.familyId;
  }

  @Interval(2000)
  async reconcileSockets() {
    if (!this.server?.sockets?.sockets) return;
    // Each replica reconciles its own sockets; no in-process event is relied on for revocation.
    await Promise.all(
      [...this.server.sockets.sockets.values()].map(async (client) => {
        try {
          if (await this.socketAuthorized(client)) return;
        } catch {
          /* fail closed */
        }
        client.emit('session_revoked', { userId: client.data.user?.sub });
        client.disconnect(true);
      }),
    );
  }

  revokeProfile(userId: string) {
    this.server.to(`USER#${userId}`).emit('profile_deleted', { userId });
    this.server.in(`USER#${userId}`).disconnectSockets(true);
  }

  /**
   * Phát sự kiện tới một gia đình cụ thể
   * @param familyId ID của gia đình
   * @param event Tên sự kiện (VD: 'chore_submitted')
   * @param payload Dữ liệu đính kèm
   */
  async emitToFamily(familyId: string, event: string, payload: any) {
    try {
      if (!familyId) return true;
      const members = await this.prisma.user.findMany({
        where: { familyId },
        select: { id: true },
      });
      if (members.length)
        this.server.to(members.map((m) => `USER#${m.id}`)).emit(event, payload);
      return true;
    } catch {
      this.logger.warn('Realtime deferred: membership unavailable');
      return false;
    }
  }

  private async emitToThread(
    threadId: string,
    event: string,
    payload: unknown,
  ) {
    if (threadId.startsWith('FAMILY_'))
      return this.emitToFamily(threadId.slice(7), event, payload);
    try {
      const ids = threadId.split('_');
      if (ids.length !== 2) return false;
      const members = await this.prisma.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, familyId: true },
      });
      if (members.length === 2 && members[0].familyId !== members[1].familyId)
        return false;
      if (members.length)
        this.server.to(members.map((m) => `USER#${m.id}`)).emit(event, payload);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Khởi tạo tín hiệu cuộc gọi sau khi xác minh thread và danh tính từ JWT.
   * Caller identity luôn lấy từ socket để client không thể giả mạo người gọi.
   */
  @SubscribeMessage('call_initiate')
  async handleCallInitiate(
    @MessageBody() payload: CallSignalPayload,
    @ConnectedSocket() client: Socket,
  ) {
    const caller = this.getAuthenticatedCallUser(client);
    if (!caller || !this.isValidCallPayload(payload)) return;

    const targetUserIds = await this.resolveCallTargets(
      payload.threadId,
      caller.sub,
      caller.familyId,
    );
    if (targetUserIds.length === 0) {
      client.emit('call_error', {
        callId: payload.callId,
        message: 'Không tìm thấy thành viên hợp lệ trong cuộc trò chuyện.',
      });
      return;
    }

    const callerLockKey = `call:active:user:${caller.sub}`;
    const callerLockAcquired = await this.redisService.setIfAbsent(
      callerLockKey,
      CALL_TTL_SECONDS,
      payload.callId,
    );
    if (!callerLockAcquired) {
      client.emit('call_busy', { callId: payload.callId });
      return;
    }

    const targetLockResults = await Promise.all(
      targetUserIds.map(async (userId) => ({
        userId,
        acquired: await this.redisService.setIfAbsent(
          `call:active:user:${userId}`,
          CALL_TTL_SECONDS,
          payload.callId,
        ),
      })),
    );
    const availableTargetIds = targetLockResults
      .filter(({ acquired }) => acquired)
      .map(({ userId }) => userId);
    if (availableTargetIds.length === 0) {
      await this.redisService.del(callerLockKey);
      client.emit('call_busy', { callId: payload.callId });
      return;
    }
    const user = await this.prisma.user.findUnique({
      where: { id: caller.sub },
      select: { name: true, parentAlias: true, avatarUrl: true },
    });
    const record: ActiveCallRecord = {
      ...payload,
      callMode: payload.threadId.startsWith('FAMILY_') ? 'GROUP' : 'DIRECT',
      callerId: caller.sub,
      callerName: user?.parentAlias || user?.name || 'Người thân',
      callerAvatarUrl: user?.avatarUrl || undefined,
      familyId: caller.familyId,
      targetUserIds: availableTargetIds,
      participantUserIds: [caller.sub],
      rejectedUserIds: [],
      status: 'RINGING',
      createdAt: new Date().toISOString(),
    };

    await this.saveCallRecord(record, CALL_TTL_SECONDS);
    await Promise.all([
      this.redisService.setEx(
        `call:room:${record.roomName}`,
        CALL_TTL_SECONDS,
        record.callId,
      ),
      this.redisService.addSetMember(
        `call:participants:${record.callId}`,
        caller.sub,
        CALL_TTL_SECONDS,
      ),
    ]);
    await this.persistCallLog('create', record.callId, () =>
      this.prisma.callLog.create({
        data: {
          callId: record.callId,
          familyId: record.familyId,
          threadId: record.threadId,
          callerId: record.callerId,
          targetUserIds: record.targetUserIds,
          participantUserIds: [record.callerId],
          callMode: record.callMode,
          callType: record.callType,
        },
      }),
    );
    availableTargetIds.forEach((userId) => {
      this.server.to(`USER#${userId}`).emit('call_incoming', record);
    });
    await Promise.allSettled(
      availableTargetIds.map((userId) =>
        this.notificationService.queuePush({
          userId,
          title: `${record.callerName} đang gọi`,
          body:
            record.callType === 'VIDEO'
              ? 'Cuộc gọi video gia đình đang chờ bạn.'
              : 'Cuộc gọi thoại gia đình đang chờ bạn.',
          template: {
            key:
              record.callType === 'VIDEO'
                ? 'INCOMING_VIDEO_CALL'
                : 'INCOMING_VOICE_CALL',
            params: { caller: record.callerName },
          },
          data: {
            type: 'INCOMING_CALL',
            callId: record.callId,
            threadId: record.threadId,
            roomName: record.roomName,
            callType: record.callType,
            callMode: record.callMode,
            callerId: record.callerId,
            callerName: record.callerName,
            callerAvatarUrl: record.callerAvatarUrl || '',
            createdAt: record.createdAt,
            expiresAtMs: String(new Date(record.createdAt).getTime() + 60_000),
          },
        }),
      ),
    );
    client.emit('call_ringing', record);
  }

  /** Chấp nhận cuộc gọi; direct call chỉ một người thắng, group call cho phép nhiều người join. */
  @SubscribeMessage('call_accept')
  async handleCallAccept(
    @MessageBody() payload: { callId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const user = this.getAuthenticatedCallUser(client);
    const call = user ? await this.getCallRecord(payload?.callId) : null;
    if (
      !user ||
      !call ||
      !['RINGING', 'CONNECTED'].includes(call.status) ||
      !call.targetUserIds.includes(user.sub)
    )
      return;

    if (call.callMode === 'DIRECT') {
      const accepted = await this.redisService.setIfAbsent(
        `call:accepted:${call.callId}`,
        CONNECTED_CALL_TTL_SECONDS,
        user.sub,
      );
      if (!accepted) {
        client.emit('call_cancelled', {
          callId: call.callId,
          reason: 'ANSWERED_ELSEWHERE',
        });
        return;
      }
    }

    const joined = await this.redisService.addSetMember(
      `call:participants:${call.callId}`,
      user.sub,
      CONNECTED_CALL_TTL_SECONDS,
    );
    if (!joined && call.participantUserIds.includes(user.sub)) return;

    const unansweredTargetIds = call.targetUserIds.filter(
      (targetId) => targetId !== user.sub,
    );
    call.status = 'CONNECTED';
    call.lastHeartbeatAt = new Date().toISOString();
    call.connectedAt = call.lastHeartbeatAt;
    const connectedAt = new Date(call.connectedAt);
    call.participantUserIds = await this.redisService.getSetMembers(
      `call:participants:${call.callId}`,
    );
    await this.saveCallRecord(call, CONNECTED_CALL_TTL_SECONDS);
    await Promise.all([
      this.redisService.setEx(
        `call:active:user:${call.callerId}`,
        CONNECTED_CALL_TTL_SECONDS,
        call.callId,
      ),
      this.redisService.setEx(
        `call:active:user:${user.sub}`,
        CONNECTED_CALL_TTL_SECONDS,
        call.callId,
      ),
      ...(call.callMode === 'DIRECT'
        ? unansweredTargetIds.map((targetId) =>
            this.redisService.del(`call:active:user:${targetId}`),
          )
        : []),
    ]);
    await this.persistCallLog('connect', call.callId, () =>
      this.prisma.callLog.update({
        where: { callId: call.callId },
        data: {
          status: 'CONNECTED',
          acceptedBy: user.sub,
          participantUserIds: call.participantUserIds,
          connectedAt,
        },
      }),
    );

    this.emitToCallParticipants(call, 'call_accepted', {
      ...call,
      acceptedBy: user.sub,
    });
    if (call.callMode === 'DIRECT') {
      unansweredTargetIds.forEach((targetId) => {
        this.server.to(`USER#${targetId}`).emit('call_cancelled', {
          callId: call.callId,
          reason: 'ANSWERED_ELSEWHERE',
        });
      });
      await this.queueCallStatePush(
        unansweredTargetIds,
        call,
        'CALL_ANSWERED_ELSEWHERE',
        'Cuộc gọi đã được nhận',
        'Một thiết bị hoặc thành viên khác đã nhận cuộc gọi.',
      );
    }
  }

  /** Gia hạn session khi participant vẫn còn ở trong phòng LiveKit. */
  @SubscribeMessage('call_heartbeat')
  async handleCallHeartbeat(
    @MessageBody() payload: { callId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const user = this.getAuthenticatedCallUser(client);
    const call = user ? await this.getCallRecord(payload?.callId) : null;
    const participantIds = call
      ? await this.redisService.getSetMembers(
          `call:participants:${call.callId}`,
        )
      : [];
    if (
      !user ||
      !call ||
      call.status !== 'CONNECTED' ||
      !participantIds.includes(user.sub)
    )
      return;

    call.lastHeartbeatAt = new Date().toISOString();
    call.participantUserIds = participantIds;
    await this.saveCallRecord(call, CONNECTED_CALL_TTL_SECONDS);
    await Promise.all([
      this.redisService.setEx(
        `call:room:${call.roomName}`,
        CONNECTED_CALL_TTL_SECONDS,
        call.callId,
      ),
      ...participantIds.map((userId) =>
        this.redisService.setEx(
          `call:active:user:${userId}`,
          CONNECTED_CALL_TTL_SECONDS,
          call.callId,
        ),
      ),
    ]);
    client.emit('call_heartbeat_ack', {
      callId: call.callId,
      expiresInSeconds: CONNECTED_CALL_TTL_SECONDS,
    });
  }

  /** Từ chối cuộc gọi mà không làm kết thúc chuông của thành viên nhóm khác. */
  @SubscribeMessage('call_reject')
  async handleCallReject(
    @MessageBody() payload: { callId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const user = this.getAuthenticatedCallUser(client);
    if (!user) return;
    try {
      return await this.rejectCallForUser(payload?.callId, user);
    } catch (error) {
      if (error instanceof ForbiddenException) return;
      throw error;
    }
  }

  /** Shared HTTP/Socket rejection. Identity and family come from authenticated
   * server context; a caller or an unrelated family cannot reject an invitation. */
  async rejectCallForUser(
    callId: string,
    user: { sub: string; familyId: string },
  ): Promise<{ rejected: boolean }> {
    const call = await this.getCallRecord(callId);
    if (!call) return { rejected: false };
    if (
      !user.sub ||
      !user.familyId ||
      call.familyId !== user.familyId ||
      !call.targetUserIds.includes(user.sub)
    ) {
      throw new ForbiddenException('Bạn không được mời vào cuộc gọi này');
    }
    if (
      (call.status !== 'RINGING' && call.callMode !== 'GROUP') ||
      call.participantUserIds.includes(user.sub)
    )
      return { rejected: false };

    // A retry for an old group invitation must not release a newer call's lock.
    if (call.rejectedUserIds.includes(user.sub)) return { rejected: true };

    // Direct accept/reject share one atomic decision. Retain a rejection marker
    // through cleanup so an accept that read the old record cannot revive it.
    if (
      call.callMode === 'DIRECT' &&
      !(await this.redisService.setIfAbsent(
        `call:accepted:${call.callId}`,
        CALL_TTL_SECONDS,
        'REJECTED',
      ))
    )
      return { rejected: false };

    await this.redisService.setEx(
      `call:rejected:${call.callId}:${user.sub}`,
      CALL_TTL_SECONDS,
      '1',
    );
    await this.redisService.del(`call:active:user:${user.sub}`);
    const rejectionStates = await Promise.all(
      call.targetUserIds.map(async (targetId) => ({
        targetId,
        rejected: Boolean(
          await this.redisService.get(
            `call:rejected:${call.callId}:${targetId}`,
          ),
        ),
      })),
    );
    call.rejectedUserIds = rejectionStates
      .filter(({ rejected }) => rejected)
      .map(({ targetId }) => targetId);
    const everyoneRejected = rejectionStates.every(({ rejected }) => rejected);

    this.server.to(`USER#${call.callerId}`).emit('call_rejected', {
      callId: call.callId,
      rejectedBy: user.sub,
      isFinal: everyoneRejected && call.status === 'RINGING',
    });
    if (everyoneRejected && call.status === 'RINGING') {
      await this.persistCallLog('reject', call.callId, () =>
        this.prisma.callLog.update({
          where: { callId: call.callId },
          data: {
            status: 'REJECTED',
            endedAt: new Date(),
            endReason: 'ALL_RECIPIENTS_REJECTED',
          },
        }),
      );
      await this.clearCallRecord(call, call.callMode === 'DIRECT');
    } else await this.saveCallRecord(call, CALL_TTL_SECONDS);
    return { rejected: true };
  }

  /** Caller hủy khi cuộc gọi vẫn đang đổ chuông. */
  @SubscribeMessage('call_cancel')
  async handleCallCancel(
    @MessageBody() payload: { callId: string; reason?: 'MISSED' },
    @ConnectedSocket() client: Socket,
  ) {
    const user = this.getAuthenticatedCallUser(client);
    const call = user ? await this.getCallRecord(payload?.callId) : null;
    if (
      !user ||
      !call ||
      call.status !== 'RINGING' ||
      call.callerId !== user.sub
    )
      return;

    this.emitToCallParticipants(call, 'call_cancelled', {
      callId: call.callId,
    });
    await this.queueCallStatePush(
      call.targetUserIds,
      call,
      'CALL_CANCELLED',
      'Cuộc gọi đã kết thúc',
      'Người gọi đã hủy cuộc gọi.',
    );
    await this.persistCallLog('cancel', call.callId, () =>
      this.prisma.callLog.update({
        where: { callId: call.callId },
        data: {
          status: payload.reason === 'MISSED' ? 'MISSED' : 'CANCELLED',
          endedAt: new Date(),
          endReason: payload.reason || 'CALLER_CANCELLED',
        },
      }),
    );
    await this.clearCallRecord(call);
  }

  /** Đồng bộ thao tác cúp máy tới tất cả participant và giải phóng busy state. */
  @SubscribeMessage('call_end')
  async handleCallEnd(
    @MessageBody() payload: { callId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const user = this.getAuthenticatedCallUser(client);
    const call = user ? await this.getCallRecord(payload?.callId) : null;
    const participantIds = call ? [call.callerId, ...call.targetUserIds] : [];
    if (!user || !call || !participantIds.includes(user.sub)) return;

    this.emitToCallParticipants(call, 'call_ended', {
      callId: call.callId,
      endedBy: user.sub,
    });
    await this.queueCallStatePush(
      participantIds.filter((participantId) => participantId !== user.sub),
      call,
      'CALL_ENDED',
      'Cuộc gọi đã kết thúc',
      'Cuộc gọi gia đình vừa kết thúc.',
    );
    const endedAt = new Date();
    const connectedAt = call.connectedAt ? new Date(call.connectedAt) : null;
    await this.persistCallLog('end', call.callId, () =>
      this.prisma.callLog.update({
        where: { callId: call.callId },
        data: {
          status: 'ENDED',
          endedAt,
          durationSeconds: connectedAt
            ? Math.max(
                0,
                Math.floor((endedAt.getTime() - connectedAt.getTime()) / 1000),
              )
            : 0,
          endReason: `ENDED_BY:${user.sub}`,
        },
      }),
    );
    await this.clearCallRecord(call);
  }

  /** Rời conference mà không kết thúc phòng của các thành viên còn lại. */
  @SubscribeMessage('call_leave')
  async handleCallLeave(
    @MessageBody() payload: { callId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const user = this.getAuthenticatedCallUser(client);
    const call = user ? await this.getCallRecord(payload?.callId) : null;
    const currentParticipantIds = call
      ? await this.redisService.getSetMembers(
          `call:participants:${call.callId}`,
        )
      : [];
    if (
      !user ||
      !call ||
      call.callMode !== 'GROUP' ||
      !currentParticipantIds.includes(user.sub)
    )
      return;

    await Promise.all([
      this.redisService.removeSetMember(
        `call:participants:${call.callId}`,
        user.sub,
      ),
      this.redisService.del(`call:active:user:${user.sub}`),
    ]);
    call.participantUserIds = await this.redisService.getSetMembers(
      `call:participants:${call.callId}`,
    );
    this.emitToCallParticipants(call, 'call_participant_left', {
      callId: call.callId,
      userId: user.sub,
      participantUserIds: call.participantUserIds,
    });

    if (call.participantUserIds.length > 0) {
      await this.saveCallRecord(call, CONNECTED_CALL_TTL_SECONDS);
      await this.persistCallLog('leave', call.callId, () =>
        this.prisma.callLog.update({
          where: { callId: call.callId },
          data: { participantUserIds: call.participantUserIds },
        }),
      );
      return;
    }

    const endedAt = new Date();
    const connectedAt = call.connectedAt ? new Date(call.connectedAt) : null;
    await this.persistCallLog('finish conference', call.callId, () =>
      this.prisma.callLog.update({
        where: { callId: call.callId },
        data: {
          status: 'ENDED',
          participantUserIds: [],
          endedAt,
          durationSeconds: connectedAt
            ? Math.max(
                0,
                Math.floor((endedAt.getTime() - connectedAt.getTime()) / 1000),
              )
            : 0,
          endReason: 'LAST_PARTICIPANT_LEFT',
        },
      }),
    );
    await this.clearCallRecord(call);
  }

  private getAuthenticatedCallUser(client: Socket) {
    const user = client.data?.user;
    if (!user?.sub || !user?.familyId) return null;
    return user as { sub: string; familyId: string };
  }

  private isValidCallPayload(payload?: CallSignalPayload): boolean {
    return Boolean(
      payload &&
      typeof payload.callId === 'string' &&
      payload.callId.length >= 8 &&
      payload.callId.length <= 128 &&
      typeof payload.threadId === 'string' &&
      payload.threadId.length > 0 &&
      payload.threadId.length <= 256 &&
      payload.roomName === payload.threadId &&
      (payload.callType === 'AUDIO' || payload.callType === 'VIDEO'),
    );
  }

  private async resolveCallTargets(
    threadId: string,
    callerId: string,
    familyId: string,
  ): Promise<string[]> {
    if (threadId === `FAMILY_${familyId}`) {
      const members = await this.prisma.user.findMany({
        where: { familyId, id: { not: callerId } },
        select: { id: true },
      });
      return members.map(({ id }) => id);
    }

    const directUserIds = threadId.split('_');
    if (directUserIds.length !== 2 || !directUserIds.includes(callerId)) {
      return [];
    }
    const targetId = directUserIds.find((id) => id !== callerId);
    if (!targetId) return [];
    const target = await this.prisma.user.findFirst({
      where: { id: targetId, familyId },
      select: { id: true },
    });
    return target ? [target.id] : [];
  }

  private async getCallRecord(
    callId?: string,
  ): Promise<ActiveCallRecord | null> {
    if (!callId) return null;
    const raw = await this.redisService.get(`call:session:${callId}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as ActiveCallRecord;
    } catch {
      return null;
    }
  }

  private async saveCallRecord(
    call: ActiveCallRecord,
    ttlSeconds: number,
  ): Promise<void> {
    await this.redisService.setEx(
      `call:session:${call.callId}`,
      ttlSeconds,
      JSON.stringify(call),
    );
  }

  private emitToCallParticipants(
    call: ActiveCallRecord,
    event: string,
    payload: Record<string, unknown>,
  ): void {
    [call.callerId, ...call.targetUserIds].forEach((userId) => {
      this.server.to(`USER#${userId}`).emit(event, payload);
    });
  }

  private async clearCallRecord(
    call: ActiveCallRecord,
    keepDecision = false,
  ): Promise<void> {
    await this.redisService.del([
      `call:session:${call.callId}`,
      ...(!keepDecision ? [`call:accepted:${call.callId}`] : []),
      `call:active:user:${call.callerId}`,
      `call:room:${call.roomName}`,
      `call:participants:${call.callId}`,
      ...call.targetUserIds.map((userId) => `call:active:user:${userId}`),
      ...call.targetUserIds.map(
        (userId) => `call:rejected:${call.callId}:${userId}`,
      ),
    ]);
  }

  private async queueCallStatePush(
    userIds: string[],
    call: ActiveCallRecord,
    type: string,
    title: string,
    body: string,
  ): Promise<void> {
    await Promise.allSettled(
      userIds.map((userId) =>
        this.notificationService.queuePush({
          userId,
          title,
          body,
          template: { key: type },
          data: { type, callId: call.callId },
        }),
      ),
    );
  }

  private async persistCallLog(
    operation: string,
    callId: string,
    write: () => Promise<unknown>,
  ): Promise<void> {
    try {
      await write();
    } catch (error) {
      this.logger.error(
        `Call history ${operation} failed for ${callId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // =========================================================================
  // HELPER METHODS FOR CHAT SERVICE (REST API CALLS THIS)
  // =========================================================================

  /**
   * Phát sự kiện (Broadcast) tin nhắn mới tới toàn bộ thành viên đang online trong Thread.
   * Phương thức này được gọi bởi ChatService sau khi lưu tin nhắn thành công vào CSDL.
   *
   * @param threadId - ID của luồng chat (VD: FAMILY#123 hoặc USER#A_USER#B)
   * @param messageData - Toàn bộ dữ liệu của tin nhắn vừa tạo
   */
  private chatRooms(threadId: string): string[] {
    if (threadId.startsWith('FAMILY_')) return [`thread:${threadId}`];
    return threadId.split('_').map((id) => `USER#${id}`);
  }

  broadcastNewMessage(threadId: string, messageData: any) {
    return this.emitToThread(threadId, 'receive_message', {
      ...messageData,
      threadId,
    });
  }

  /**
   * Phát sự kiện cập nhật trạng thái "đang gõ phím" tới các thành viên khác trong Thread.
   *
   * @param threadId - ID của luồng chat
   * @param userId - ID của người đang gõ phím
   * @param isTyping - Trạng thái: true (đang gõ), false (ngừng gõ)
   */
  broadcastUserTyping(threadId: string, userId: string, isTyping: boolean) {
    return this.emitToThread(threadId, 'user_typing', {
      threadId,
      userId,
      isTyping,
    });
  }

  /**
   * Phát sự kiện cập nhật trạng thái tin nhắn (VD: Đã đọc).
   * Giúp Client hiển thị icon "Seen" theo thời gian thực.
   *
   * @param threadId - ID của luồng chat
   * @param userId - ID của người vừa xem tin nhắn
   * @param messageId - ID của tin nhắn cuối cùng được xem
   */
  broadcastMessageRead(threadId: string, userId: string, messageId: string) {
    return this.emitToThread(threadId, 'message_status_update', {
      threadId,
      userId,
      messageId,
      status: 'READ',
    });
  }

  /**
   * Phát sự kiện khi danh sách ghim tin nhắn thay đổi (Ghim / Tháo ghim).
   *
   * @param threadId - ID của luồng chat
   * @param pinnedMessageIds - Mảng chứa các ID tin nhắn đang được ghim
   */
  broadcastMessagePinned(threadId: string, pinnedMessageIds: string[]) {
    return this.emitToThread(threadId, 'message_pinned_update', {
      threadId,
      pinnedMessageIds,
    });
  }

  // =========================================================================
  // SOCKET EVENT LISTENERS (FROM CLIENT)
  // =========================================================================

  /**
   * Lắng nghe sự kiện 'typing' trực tiếp từ phía Client.
   * Tự động Broadcast trạng thái gõ phím này tới những người dùng khác trong Thread
   * (Ngoại trừ chính người gửi nhờ `client.broadcast.to`).
   *
   * @param payload - Payload chứa threadId và trạng thái isTyping
   * @param client - Socket kết nối của người gửi để xác định danh tính (userId)
   */
  @SubscribeMessage('typing')
  handleTyping(
    @MessageBody() payload: { threadId: string; isTyping: boolean },
    @ConnectedSocket() client: Socket,
  ) {
    if (!payload || typeof payload.threadId !== 'string') return;
    const user = client.data?.user;
    if (!user) return;
    const { threadId } = payload;
    const direct = threadId.split('_');
    if (
      threadId.startsWith('FAMILY_')
        ? threadId !== `FAMILY_${user.familyId}`
        : direct.length !== 2 || !direct.includes(user.sub)
    )
      return;
    void this.emitToThread(threadId, 'user_typing', {
      threadId,
      userId: user.sub,
      isTyping: payload.isTyping,
    });
  }

  /**
   * Cập nhật vị trí GPS (Live Tracking) của người dùng liên tục.
   * Dữ liệu được lưu vào PostgreSQL (Bảng User) và Broadcast cho mọi người trong gia đình.
   *
   * @param payload Tọa độ Kinh độ (lng) - Vĩ độ (lat)
   * @param client Kết nối Socket của người gửi
   */
  @SubscribeMessage('update_location')
  async handleLocationUpdate(
    @MessageBody() payload: { lat: number; lng: number },
    @ConnectedSocket() client: Socket,
  ) {
    const user = client.data?.user;
    if (!user || !user.familyId) return;

    const timestamp = new Date().toISOString();

    // Lưu đè vào PostgreSQL User profile
    await this.prisma.user.update({
      where: { id: user.sub },
      data: {
        lastLocation: {
          lat: payload.lat,
          lng: payload.lng,
          updatedAt: timestamp,
        },
      },
    });

    // Dùng client.broadcast để phát cho tất cả trừ người gửi
    void this.emitToFamily(user.familyId, 'location_updated', {
      userId: user.sub,
      lat: payload.lat,
      lng: payload.lng,
      timestamp,
    });
  }
}
