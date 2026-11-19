import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  BadRequestException,
  Logger,
  ConflictException,
} from '@nestjs/common';
import { AiService, AnalyzeImageResponse } from '../ai/ai.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import {
  CreateChoreDto,
  UpdateChoreDto,
  SubmitChoreDto,
  ReviewChoreDto,
} from './dto/chore.dto';
import { AssignedChore, AiChoreType, ChoreStatus, ReviewSource, TransactionType, Role, Prisma } from '@prisma/client';
import { NotificationService } from '../notifications/notification.service';
import { EventEmitter2 } from '@nestjs/event-emitter';

@Injectable()
export class ChoreService {
  private readonly logger = new Logger(ChoreService.name);

  constructor(
    private prisma: PrismaService,
    private aiService: AiService,
    private eventsGateway: EventsGateway,
    private notificationService: NotificationService,
    private eventEmitter: EventEmitter2,
  ) {}

  /**
   * Phụ huynh tạo mới một công việc nhà (Chore) và giao cho Trẻ.
   * @param parentId ID của phụ huynh tạo chore.
   * @param familyId ID của gia đình.
   * @param dto Thông tin chore (tiêu đề, phần thưởng, hạn chót, cấu hình AI...).
   */
  async createChore(parentId: string, familyId: string, dto: CreateChoreDto) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException('UNAUTHORIZED_ONLY_PARENTS_CREATE_CHORE');

    const kid = await this.prisma.user.findFirst({
      where: { id: dto.kidId, familyId, role: Role.KID },
    });
    if (!kid) throw new NotFoundException('NOT_FOUND_KID_IN_FAMILY');

    this.validateAiConfig(dto.aiReview, dto.requireProof, dto.aiChoreType);
    const chore = await this.prisma.assignedChore.create({
      data: {
        familyId,
        parentId,
        kidId: dto.kidId,
        title: dto.title,
        starsReward: dto.starsReward,
        dueDate: new Date(dto.dueDate),
        timeOfDay: dto.timeOfDay as any,
        alarmTime: dto.alarmTime,
        reminderOffset: dto.reminderOffset ?? 10,
        requireProof: dto.requireProof,
        aiReview: dto.aiReview,
        aiChoreType: dto.aiChoreType,
        repeatSchedule: dto.repeatSchedule ? dto.repeatSchedule : Prisma.DbNull,
        description: dto.description,
        imageUrl: dto.imageUrl,
        status: ChoreStatus.PENDING,
      },
    });

    // Nếu là nhiệm vụ lặp lại và hôm nay khớp với lịch lặp, sinh ngay Instance cho ngày hôm nay
    const DAY_MAP = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const todayStr = DAY_MAP[new Date().getDay()];
    if (
      Array.isArray(dto.repeatSchedule) &&
      dto.repeatSchedule.includes(todayStr as any)
    ) {
      const endOfToday = new Date();
      endOfToday.setHours(23, 59, 59, 999);

      await this.prisma.assignedChore.create({
        data: {
          familyId,
          parentId,
          kidId: dto.kidId,
          title: dto.title,
          starsReward: dto.starsReward,
          status: ChoreStatus.PENDING,
          timeOfDay: dto.timeOfDay as any,
          alarmTime: dto.alarmTime,
          reminderOffset: dto.reminderOffset ?? 10,
          requireProof: dto.requireProof,
          aiReview: dto.aiReview,
        aiChoreType: dto.aiChoreType,
          repeatSchedule: Prisma.DbNull, // Instance không lặp lại nữa
          baseChoreId: chore.id, // Liên kết với Template gốc
          dueDate: endOfToday,
          description: dto.description,
          imageUrl: dto.imageUrl,
        },
      });
    }

    const parentName = parent.name || 'Phụ huynh';
    const kidName = kid.name || 'Bé';
    const notifyMsg = `${kidName} ơi, ${parentName} vừa thêm nhiệm vụ mới hãy vào xem nhé`;

    // Realtime Socket Event to Kid & Family
    this.eventsGateway.emitToFamily(familyId, 'chore_created', {
      choreId: chore.id,
      title: chore.title,
      kidId: dto.kidId,
      kidName,
      parentName,
      message: notifyMsg,
    });

    // Push Notification
    this.notificationService.queuePush({
      userId: dto.kidId,
      title: 'Việc nhà mới! 🧹',
      body: notifyMsg,
      data: { choreId: chore.id, type: 'CHORE_ASSIGNED' },
    });

    return chore;
  }

  /**
   * Lấy danh sách việc nhà của toàn bộ gia đình trong một ngày cụ thể.
   * @param familyId ID của gia đình.
   * @param date Ngày lọc dữ liệu (tùy chọn).
   */
  async getFamilyChores(familyId: string, date?: string) {
    const whereClause: any = {
      familyId,
    };

    if (date) {
      const startOfDay = new Date(date);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(date);
      endOfDay.setHours(23, 59, 59, 999);

      whereClause.dueDate = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }

    return this.prisma.assignedChore.findMany({
      where: whereClause,
      include: {
        kid: { select: { id: true, name: true, avatarUrl: true } },
      },
      orderBy: { dueDate: 'asc' },
    });
  }

  /**
   * Lấy danh sách toàn bộ việc nhà của một trẻ cụ thể.
   * @param familyId ID của gia đình.
   * @param kidId ID của trẻ.
   */
  async getKidChores(familyId: string, kidId: string) {
    return this.prisma.assignedChore.findMany({
      where: { familyId, kidId },
      orderBy: { dueDate: 'asc' },
    });
  }

  /**
   * Lấy danh sách mẫu việc nhà (Task Templates).
   * Cung cấp gợi ý nhanh cho phụ huynh khi tạo mới việc nhà.
   */
  async getTemplates() {
    return this.prisma.taskTemplate.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Hàm cốt lõi thực thi Database Transaction khi một việc nhà được Duyệt (Approved).
   * Đảm bảo tính toàn vẹn (ACID): Cập nhật trạng thái Chore, Cộng sao thưởng cho bé, và Ghi log giao dịch.
   * Nếu 1 trong 3 bước lỗi, toàn bộ thao tác sẽ bị Rollback.
   * @param chore Đối tượng Chore đã được tìm thấy trong DB.
   */
  private validateAiConfig(aiReview?: boolean, requireProof?: boolean, type?: AiChoreType | null) {
    if (aiReview && (!requireProof || !type)) {
      throw new BadRequestException('AI_REVIEW_REQUIRES_PROOF_AND_SUPPORTED_TYPE');
    }
  }

  private snapshot(chore: AssignedChore): Prisma.AssignedChoreWhereInput {
    // Compare status AND revision after slow inference: never approve a stale photo/task.
    return { id: chore.id, familyId: chore.familyId, kidId: chore.kidId,
      status: chore.status, updatedAt: chore.updatedAt };
  }

  private async transition(chore: AssignedChore, data: Prisma.AssignedChoreUpdateManyMutationInput) {
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.assignedChore.updateMany({ where: this.snapshot(chore), data });
      if (changed.count !== 1) throw new ConflictException('CHORE_CHANGED_RELOAD');
      return tx.assignedChore.findUniqueOrThrow({ where: { id: chore.id } });
    });
  }

  private async executeApproveChoreTransaction(
    chore: AssignedChore,
    source: ReviewSource = ReviewSource.PARENT,
    metadata: Prisma.AssignedChoreUpdateManyMutationInput = {},
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.assignedChore.updateMany({
        where: this.snapshot(chore),
        data: { ...metadata, status: ChoreStatus.APPROVED,
          reviewSource: source, parentFeedback: null },
      });
      if (changed.count !== 1) throw new ConflictException('CHORE_CHANGED_RELOAD');
      await tx.user.update({
        where: { id: chore.kidId },
        data: { starBalance: { increment: chore.starsReward },
          totalStarsEarned: { increment: chore.starsReward } },
      });
      await tx.transaction.create({
        data: { familyId: chore.familyId, userId: chore.kidId, type: TransactionType.EARN,
          amount: chore.starsReward, description: `Hoàn thành việc nhà: ${chore.title}`,
          referenceId: chore.id },
      });
      return tx.assignedChore.findUniqueOrThrow({ where: { id: chore.id } });
    });
    // Emit only after commit; losing concurrent requests do not award stars or emit events.
    this.eventEmitter.emit('chore.approved', {
      kidId: chore.kidId, choreId: chore.id, familyId: chore.familyId, title: chore.title,
    });
    return updated;
  }

  /**
   * Trẻ em báo cáo hoàn thành việc nhà (Kèm ảnh minh chứng nếu có yêu cầu).
   * Luồng đặc biệt: Nếu chore có cờ aiReview = true, hệ thống gọi gRPC sang FastAPI để chấm điểm AI tự động.
   * @param kidId ID của trẻ báo cáo.
   * @param familyId ID của gia đình.
   * @param choreId ID của việc nhà.
   * @param dto Chứa đường dẫn ảnh minh chứng (proofImageUrl).
   */
  async submitChore(kidId: string, familyId: string, choreId: string, dto: SubmitChoreDto) {
    const chore = await this.prisma.assignedChore.findFirst({
      where: { id: choreId, familyId, kidId },
    });
    if (!chore) throw new NotFoundException('NOT_FOUND_CHORE');
    if (chore.status !== ChoreStatus.PENDING && chore.status !== ChoreStatus.REJECTED) {
      throw new BadRequestException('CANNOT_SUBMIT_CHORE_IN_CURRENT_STATUS');
    }
    if (Array.isArray(chore.repeatSchedule) && chore.repeatSchedule.length > 0) {
      throw new BadRequestException('SUBMIT_CHORE_INSTANCE_NOT_TEMPLATE');
    }
    if (chore.requireProof && !dto.proofImageUrl) {
      throw new BadRequestException('BAD_REQUEST_PROOF_REQUIRED');
    }
    const kid = await this.prisma.user.findUnique({ where: { id: kidId }, select: { name: true } });
    let ai: AnalyzeImageResponse | undefined;
    if (chore.requireProof && chore.aiReview && chore.aiChoreType && dto.proofImageUrl) {
      try {
        ai = await this.aiService.analyzeChoreImage(dto.proofImageUrl, chore.aiChoreType);
      } catch {
        this.logger.warn('AI unavailable; keeping parent review available');
      }
    }
    const positiveLabels: Record<AiChoreType, string> = {
      MAKE_BED: 'bed_made', CLEAN_ROOM: 'tidy_room', FOLD_CLOTHES: 'folded_clothes',
      CLEAN_DESK: 'tidy_desk', FEED_PET: 'pet_bowl_full', WASH_DISHES: 'washed_dishes',
      TAKE_OUT_TRASH: 'trash_taken_out',
    };
    const validScore = ai && Number.isFinite(ai.confidence) && ai.confidence >= 0 && ai.confidence <= 1;
    const approved = !!(ai && validScore && ai.isApproved && ai.message === 'AI_APPROVED'
      && ai.confidence >= this.aiService.approvalThreshold
      && chore.aiChoreType && ai.detectedLabel === positiveLabels[chore.aiChoreType]
      && ai.modelVersion);
    const metadata: Prisma.AssignedChoreUpdateManyMutationInput = {
      proofImageUrl: dto.proofImageUrl ?? null,
      reviewSource: null,
      aiConfidence: ai && validScore ? ai.confidence : null,
      aiDetectedLabel: ai?.detectedLabel || null,
      aiModelVersion: ai?.modelVersion || null,
      aiReviewedAt: ai && validScore && ai.modelVersion ? new Date() : null,
    };
    // Only catch inference errors above: a failed/stale DB transition must NOT fall through.
    const result = approved
      ? await this.executeApproveChoreTransaction(chore, ReviewSource.AI, metadata)
      : await this.transition(chore, {
          ...metadata, status: ChoreStatus.WAITING_APPROVAL,
          parentFeedback: chore.aiReview ? 'Ảnh cần phụ huynh kiểm tra và duyệt.' : null,
        });
    this.eventsGateway.emitToFamily(familyId, 'chore_submitted', {
      choreId, title: chore.title, kidId, kidName: kid?.name || 'Bé',
      status: result.status, reviewSource: result.reviewSource,
      ...(approved ? { starsAwarded: chore.starsReward } : {}),
    });
    if (!approved) {
      this.eventEmitter.emit('chore.submitted', {
        familyId, kidId, kidName: kid?.name || 'Bé', title: chore.title,
      });
    }
    this.notificationService.queuePush({
      userId: chore.parentId,
      title: approved ? 'Bé đã hoàn thành! 🌟' : 'Bé đã nộp bài! 📸',
      body: approved ? `AI đã duyệt việc ${chore.title}.` : `Phụ huynh kiểm tra việc ${chore.title} nhé!`,
      data: { choreId, type: approved ? 'CHORE_AUTO_APPROVED' : 'CHORE_WAITING_APPROVAL' },
    });
    return result;
  }

  /**
   * Phụ huynh duyệt thủ công việc nhà (Approved / Rejected) trong trường hợp không cấu hình AI,
   * hoặc AI bị lỗi trả về fallback chờ duyệt.
   * @param parentId ID của phụ huynh duyệt.
   * @param familyId ID của gia đình.
   * @param choreId ID của việc nhà cần duyệt.
   * @param dto Quyết định duyệt và lời phê (nếu từ chối).
   */
  async reviewChore(
    parentId: string,
    familyId: string,
    choreId: string,
    dto: ReviewChoreDto,
  ) {
    const chore = await this.prisma.assignedChore.findFirst({
      where: { id: choreId, familyId, parentId },
    });

    if (!chore) throw new NotFoundException('NOT_FOUND_CHORE_OR_DENIED');
    if (chore.status !== ChoreStatus.WAITING_APPROVAL) {
      throw new BadRequestException('BAD_REQUEST_CHORE_NOT_WAITING');
    }

    if (dto.status === 'APPROVED') {
      const result = await this.executeApproveChoreTransaction(chore);
      this.eventsGateway.emitToFamily(familyId, 'chore_reviewed', {
        choreId,
        title: chore.title,
        kidId: chore.kidId,
        status: 'APPROVED',
        starsAwarded: chore.starsReward,
      });
      this.notificationService.queuePush({
        userId: chore.kidId,
        title: 'Tuyệt vời! 🎉',
        body: `Con đã được cộng ${chore.starsReward} sao cho việc ${chore.title}.`,
        data: { choreId, type: 'CHORE_APPROVED' },
      });
      return result;
    } else {
      const result = await this.transition(chore, {
        status: ChoreStatus.REJECTED, reviewSource: ReviewSource.PARENT,
        parentFeedback: dto.parentFeedback,
      });
      this.eventsGateway.emitToFamily(familyId, 'chore_reviewed', {
        choreId,
        title: chore.title,
        kidId: chore.kidId,
        status: 'REJECTED',
        feedback: dto.parentFeedback,
      });
      this.notificationService.queuePush({
        userId: chore.kidId,
        title: 'Cố lên nào! 💪',
        body: `Việc ${chore.title} chưa đạt, bố mẹ có để lại lời nhắn cho con đó.`,
        data: { choreId, type: 'CHORE_REJECTED' },
      });
      return result;
    }
  }

  /**
   * Phụ huynh xóa bỏ một công việc nhà.
   * @param parentId ID của phụ huynh.
   * @param familyId ID của gia đình.
   * @param choreId ID của việc nhà cần xóa.
   */
  async deleteChore(parentId: string, familyId: string, choreId: string) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException('UNAUTHORIZED_ONLY_PARENTS_DELETE_CHORE');

    const chore = await this.prisma.assignedChore.findFirst({
      where: { id: choreId, familyId },
    });
    if (!chore) throw new NotFoundException('Chore not found');

    const targetTemplateId = chore.baseChoreId || chore.id;

    // Xóa cả bản ghi được chỉ định VÀ bản ghi gốc/con liên quan để tránh hiện tượng xóa Instance xong lại hiện lùi về Template (phải bấm xóa 2 lần)
    await this.prisma.assignedChore.deleteMany({
      where: {
        familyId,
        OR: [
          { id: choreId },
          { id: targetTemplateId },
          { baseChoreId: targetTemplateId },
          { baseChoreId: choreId },
        ],
      },
    });

    this.eventsGateway.emitToFamily(familyId, 'chore_deleted', {
      id: choreId,
      templateId: targetTemplateId,
    });

    return { success: true };
  }

  /**
   * Phụ huynh cập nhật thông tin một công việc nhà (Chore).
   * @param parentId ID của phụ huynh.
   * @param familyId ID của gia đình.
   * @param choreId ID của công việc nhà.
   * @param dto Thông tin chore cần cập nhật.
   */
  async updateChore(
    parentId: string,
    familyId: string,
    choreId: string,
    dto: UpdateChoreDto,
  ) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException('UNAUTHORIZED_ONLY_PARENTS_UPDATE_CHORE');

    const chore = await this.prisma.assignedChore.findFirst({
      where: { id: choreId, familyId },
    });
    if (!chore) throw new NotFoundException('Chore not found');

    if (chore.status === ChoreStatus.APPROVED || chore.status === ChoreStatus.WAITING_APPROVAL) {
      throw new BadRequestException('CANNOT_EDIT_SUBMITTED_CHORE');
    }
    const nextAi = dto.aiReview ?? chore.aiReview;
    const nextProof = dto.requireProof ?? chore.requireProof;
    const nextType = dto.aiChoreType === undefined ? chore.aiChoreType : dto.aiChoreType;
    this.validateAiConfig(nextAi, nextProof, nextType);

    if (dto.kidId) {
      const kid = await this.prisma.user.findFirst({
        where: { id: dto.kidId, familyId, role: Role.KID },
      });
      if (!kid) throw new NotFoundException('NOT_FOUND_KID_IN_FAMILY');
    }

    const updateData: any = {};
    if (dto.title !== undefined) updateData.title = dto.title;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.kidId !== undefined) updateData.kidId = dto.kidId;
    if (dto.starsReward !== undefined) updateData.starsReward = dto.starsReward;
    if (dto.dueDate !== undefined) updateData.dueDate = new Date(dto.dueDate);
    if (dto.timeOfDay !== undefined)
      updateData.timeOfDay = dto.timeOfDay as any;
    if (dto.alarmTime !== undefined) updateData.alarmTime = dto.alarmTime;
    if (dto.reminderOffset !== undefined)
      updateData.reminderOffset = dto.reminderOffset;
    if (dto.requireProof !== undefined)
      updateData.requireProof = dto.requireProof;
    if (dto.aiReview !== undefined) updateData.aiReview = dto.aiReview;
    if (dto.aiChoreType !== undefined) updateData.aiChoreType = dto.aiChoreType;
    if (dto.imageUrl !== undefined) updateData.imageUrl = dto.imageUrl;
    if (dto.repeatSchedule !== undefined) {
      updateData.repeatSchedule = dto.repeatSchedule
        ? dto.repeatSchedule
        : Prisma.DbNull;
    }

    const updated = await this.transition(chore, updateData);

    return updated;
  }
}
