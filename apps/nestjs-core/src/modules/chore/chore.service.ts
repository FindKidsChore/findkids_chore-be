import {
  recordAchievement,
  choreAchievementEvidence,
} from '../achievements/achievement-recording';
import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  BadRequestException,
  Logger,
  ConflictException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  AiService,
  AnalyzeImageResponse,
  PAUSED_AI_CHORE_TYPES,
  COCO_TARGET_LABELS,
} from '../ai/ai.service';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import {
  CreateChoreDto,
  CreateChoreBatchDto,
  UpdateChoreDto,
  SubmitChoreDto,
  ReviewChoreDto,
} from './dto/chore.dto';
import {
  AssignedChore,
  AiChoreType,
  ChoreStatus,
  ReviewSource,
  TransactionType,
  Role,
  Prisma,
} from '@prisma/client';
import { NotificationService } from '../notifications/notification.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Interval } from '@nestjs/schedule';
import {
  deadlineOnDay,
  resetChoreReminders,
  validRetryDeadline,
  nextAwake,
  clampChoreDeadlineTime,
  clampChoreDueDate,
  normalizeChoreStartTime,
} from '@findkids/ts-types';
import {
  getPetSubmissionDay,
  recordPetTask,
} from '../pet-streak/pet-streak-write';

const STATE_LABELS: Record<
  AiChoreType,
  { positive: string; negative: string }
> = {
  MAKE_BED: { positive: 'bed_made', negative: 'bed_unmade' },
  CLEAN_ROOM: { positive: 'tidy_room', negative: 'messy_room' },
  FOLD_CLOTHES: { positive: 'folded_clothes', negative: 'unfolded_clothes' },
  CLEAN_DESK: { positive: 'tidy_desk', negative: 'messy_desk' },
  FEED_PET: { positive: 'pet_bowl_full', negative: 'pet_bowl_empty' },
  WASH_DISHES: { positive: 'washed_dishes', negative: 'unwashed_dishes' },
  TAKE_OUT_TRASH: {
    positive: 'trash_taken_out',
    negative: 'trash_not_taken_out',
  },
};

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

    const data = await this.buildChoreData(
      this.prisma,
      parentId,
      familyId,
      dto,
    );
    const chore = await this.persistAssignment(
      this.prisma,
      data,
      kid.id,
      new Date(),
    );
    this.notifyAssignment(chore, kid.name, parent.name);
    return chore;
  }

  /** Validate and persist all assignments together, replaying committed requests safely. */
  async createChoreBatch(
    parentId: string,
    familyId: string,
    dto: CreateChoreBatchDto,
  ) {
    if (!familyId)
      throw new UnauthorizedException('UNAUTHORIZED_ONLY_PARENTS_CREATE_CHORE');
    const { kidIds, requestId, ...settings } = dto;
    const recipients = [...kidIds].sort();
    const payloadHash = createHash('sha256')
      .update(
        JSON.stringify([
          recipients,
          Object.entries(settings).sort(([a], [b]) => a.localeCompare(b)),
        ]),
      )
      .digest('hex');
    const key = { familyId, parentId, requestId: requestId.toLowerCase() };

    const result = await this.prisma.$transaction(
      async (tx) => {
        const parent = await tx.user.findFirst({
          where: { id: parentId, familyId, role: Role.PARENT },
          select: { name: true },
        });
        if (!parent)
          throw new UnauthorizedException(
            'UNAUTHORIZED_ONLY_PARENTS_CREATE_CHORE',
          );

        // Concurrent retries wait on the same unique key before seeing the committed result.
        const { count } = await tx.choreAssignmentBatch.createMany({
          data: { ...key, payloadHash, assignedCount: recipients.length },
          skipDuplicates: true,
        });
        if (!count) {
          const previous = await tx.choreAssignmentBatch.findUniqueOrThrow({
            where: { familyId_parentId_requestId: key },
          });
          if (previous.payloadHash !== payloadHash) {
            throw new ConflictException('CHORE_ASSIGNMENT_REQUEST_REUSED');
          }
          return {
            assignedCount: previous.assignedCount,
            assignments: [],
            parentName: parent.name,
          };
        }

        const kids = await tx.user.findMany({
          where: { id: { in: recipients }, familyId, role: Role.KID },
          select: { id: true, name: true },
        });
        if (kids.length !== recipients.length)
          throw new NotFoundException('NOT_FOUND_KID_IN_FAMILY');
        const data = await this.buildChoreData(
          tx,
          parentId,
          familyId,
          settings,
        );
        const now = new Date();
        const assignments: { chore: AssignedChore; kidName: string }[] = [];
        for (const kid of kids) {
          const chore = await this.persistAssignment(tx, data, kid.id, now);
          assignments.push({ chore, kidName: kid.name });
        }
        return {
          assignedCount: assignments.length,
          assignments,
          parentName: parent.name,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );

    for (const { chore, kidName } of result.assignments) {
      try {
        this.notifyAssignment(chore, kidName, result.parentName);
      } catch (error) {
        this.logger.warn(`Unable to notify about chore ${chore.id}`, error);
      }
    }
    return { assignedCount: result.assignedCount };
  }

  private async buildChoreData(
    tx: Prisma.TransactionClient,
    parentId: string,
    familyId: string,
    dto: Omit<CreateChoreDto, 'kidId'>,
  ) {
    this.validateAiConfig(dto.aiReview, dto.requireProof, dto.aiChoreType);
    dto = {
      ...dto,
      alarmTime:
        normalizeChoreStartTime(dto.timeOfDay ?? 'ANYTIME', dto.alarmTime) ??
        undefined,
    };
    const selectedDeadline = clampChoreDeadlineTime(
      dto.timeOfDay ?? 'ANYTIME',
      dto.deadlineTime,
      dto.alarmTime,
    );
    dto = {
      ...dto,
      deadlineTime: clampChoreDeadlineTime(
        dto.timeOfDay ?? 'ANYTIME',
        dto.deadlineTime,
        dto.alarmTime,
      ),
      dueDate: (dto.deadlineTime
        ? deadlineOnDay(
            new Date(dto.dueDate),
            dto.timeOfDay ?? 'ANYTIME',
            selectedDeadline,
          )
        : clampChoreDueDate(
            dto.timeOfDay ?? 'ANYTIME',
            new Date(dto.dueDate),
            dto.alarmTime,
          )
      ).toISOString(),
    };
    const catalog = dto.catalogTemplateId
      ? await tx.taskTemplate.findFirst({
          where: { id: dto.catalogTemplateId, title: dto.title },
          select: { id: true },
        })
      : null;
    return {
      familyId,
      parentId,
      title: dto.title,
      ...(catalog && { catalogTemplateId: catalog.id }),
      starsReward: dto.starsReward,
      dueDate: new Date(dto.dueDate),
      timeOfDay: dto.timeOfDay,
      alarmTime: dto.alarmTime,
      deadlineTime:
        dto.deadlineTime ??
        { MORNING: '12:00', AFTERNOON: '18:00', EVENING: '21:00' }[
          dto.timeOfDay ?? 'ANYTIME'
        ] ??
        null,
      penaltyEnabled: dto.penaltyEnabled ?? false,
      ...resetChoreReminders(
        new Date(dto.dueDate),
        dto.timeOfDay ?? 'ANYTIME',
        dto.penaltyEnabled ?? false,
      ),
      reminderOffset: dto.reminderOffset ?? 10,
      requireProof: dto.requireProof,
      aiReview: dto.aiReview,
      aiChoreType: dto.aiChoreType,
      repeatSchedule: dto.repeatSchedule ? dto.repeatSchedule : Prisma.DbNull,
      description: dto.description,
      imageUrl: dto.imageUrl,
      status: ChoreStatus.PENDING,
    };
  }

  private async persistAssignment(
    tx: Prisma.TransactionClient,
    data: Omit<Prisma.AssignedChoreUncheckedCreateInput, 'kidId'>,
    kidId: string,
    now: Date,
  ) {
    const chore = await tx.assignedChore.create({ data: { ...data, kidId } });
    const DAY_MAP = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    if (
      Array.isArray(data.repeatSchedule) &&
      data.repeatSchedule.includes(DAY_MAP[now.getDay()]) &&
      new Date(data.dueDate) <= endOfToday
    ) {
      await tx.assignedChore.create({
        data: {
          ...data,
          kidId,
          repeatSchedule: Prisma.DbNull,
          baseChoreId: chore.id,
          dueDate:
            data.penaltyEnabled || data.deadlineTime
              ? deadlineOnDay(
                  now,
                  data.timeOfDay ?? 'ANYTIME',
                  data.deadlineTime,
                )
              : endOfToday,
          ...resetChoreReminders(
            data.penaltyEnabled || data.deadlineTime
              ? deadlineOnDay(
                  now,
                  data.timeOfDay ?? 'ANYTIME',
                  data.deadlineTime,
                )
              : endOfToday,
            data.timeOfDay ?? 'ANYTIME',
            data.penaltyEnabled ?? false,
            now,
          ),
        },
      });
    }
    return chore;
  }

  private notifyAssignment(
    chore: AssignedChore,
    childName: string,
    creatorName: string,
  ) {
    const parentName = creatorName || 'Phụ huynh';
    const kidName = childName || 'Bé';
    const notifyMsg = `${kidName} ơi, ${parentName} vừa thêm nhiệm vụ mới hãy vào xem nhé`;

    // Realtime Socket Event to Kid & Family
    this.eventsGateway.emitToFamily(chore.familyId, 'chore_created', {
      choreId: chore.id,
      title: chore.title,
      catalogTemplateId: chore.catalogTemplateId,
      kidId: chore.kidId,
      kidName,
      parentName,
      message: notifyMsg,
    });

    // Push Notification
    this.queueChorePush({
      userId: chore.kidId,
      title: 'Việc nhà mới! 🧹',
      body: notifyMsg,
      template: {
        key: 'CHORE_ASSIGNED',
        params: {
          kid: kidName,
          parent: parentName,
          task: chore.title,
          taskCatalogId: chore.catalogTemplateId ?? '',
        },
      },
      data: { choreId: chore.id, type: 'CHORE_ASSIGNED' },
    });
  }

  private queueChorePush(
    payload: Parameters<NotificationService['queuePush']>[0],
  ) {
    void this.notificationService
      .queuePush(payload)
      .catch(() =>
        this.logger.warn(
          `Unable to queue chore notification (${payload.template?.key ?? 'unknown'})`,
        ),
      );
  }

  /**
   * Lấy danh sách việc nhà của toàn bộ gia đình trong một ngày cụ thể.
   * @param familyId ID của gia đình.
   * @param date Ngày lọc dữ liệu (tùy chọn).
   */
  private dayScope(from?: string, to?: string): Prisma.AssignedChoreWhereInput {
    const start = from === undefined ? new Date() : new Date(from);
    if (from === undefined) start.setHours(0, 0, 0, 0);
    const end = to === undefined ? new Date(start) : new Date(to);
    if (to === undefined) end.setDate(end.getDate() + 1);
    const duration = end.getTime() - start.getTime();
    if (
      (from === undefined) !== (to === undefined) ||
      [from, to].some(
        (v) =>
          v !== undefined &&
          (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T.*Z$/.test(v)),
      ) ||
      !(duration > 0 && duration <= 25 * 3600000)
    ) {
      throw new BadRequestException('Invalid date window (maximum 25 hours)');
    }
    return {
      OR: [
        { dueDate: { gte: start, lt: end } },
        {
          baseChoreId: null,
          repeatSchedule: { not: Prisma.DbNull },
          NOT: { repeatSchedule: { equals: [] } },
          dueDate: { lt: end },
        },
        { status: { in: ['WAITING_APPROVAL', 'REJECTED'] } },
      ],
    };
  }

  private recurrenceDay(value?: string) {
    const today = new Date();
    const key =
      value ??
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key))
      throw new BadRequestException('INVALID_TARGET_DATE');
    const [year, month, day] = key.split('-').map(Number);
    const start = new Date(year, month - 1, day);
    if (
      start.getFullYear() !== year ||
      start.getMonth() !== month - 1 ||
      start.getDate() !== day
    )
      throw new BadRequestException('INVALID_TARGET_DATE');
    const end = new Date(year, month - 1, day + 1);
    return { key, start, end };
  }

  private recurrenceScope(value?: string): 'SINGLE' | 'ALL_FOLLOWING' | 'ALL' {
    if (value === undefined || value === 'SINGLE') return 'SINGLE';
    if (value === 'ALL_FOLLOWING' || value === 'ALL') return value;
    throw new BadRequestException('INVALID_RECURRENCE_SCOPE');
  }

  async getFamilyChores(
    familyId: string,
    date?: string,
    from?: string,
    to?: string,
  ) {
    const whereClause: Prisma.AssignedChoreWhereInput = {
      familyId,
    };

    if (!familyId) throw new UnauthorizedException();
    if (!date) Object.assign(whereClause, this.dayScope(from, to));
    if (date) {
      if (
        from !== undefined ||
        to !== undefined ||
        !Number.isFinite(Date.parse(date))
      )
        throw new BadRequestException('Invalid date');
      const startOfDay = new Date(date);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(date);
      endOfDay.setHours(23, 59, 59, 999);

      whereClause.dueDate = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }

    const rows = await this.prisma.assignedChore.findMany({
      where: whereClause,
      include: {
        kid: { select: { id: true, name: true, avatarUrl: true } },
      },
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    });
    const selected = new Date(date ?? from ?? new Date());
    const key = `${selected.getFullYear()}-${String(selected.getMonth() + 1).padStart(2, '0')}-${String(selected.getDate()).padStart(2, '0')}`;
    const dayStart = new Date(
      selected.getFullYear(),
      selected.getMonth(),
      selected.getDate(),
    );
    const dayEnd = new Date(
      selected.getFullYear(),
      selected.getMonth(),
      selected.getDate() + 1,
    );
    return rows.filter(
      (row) =>
        row.baseChoreId ||
        !Array.isArray(row.repeatSchedule) ||
        (row.dueDate < dayEnd &&
          (!row.endDate || row.endDate >= dayStart) &&
          !row.excludedDates?.includes(key)),
    );
  }

  /**
   * Lấy danh sách toàn bộ việc nhà của một trẻ cụ thể.
   * @param familyId ID của gia đình.
   * @param kidId ID của trẻ.
   */
  async getKidChores(
    familyId: string,
    kidId: string,
    from?: string,
    to?: string,
  ) {
    if (!familyId) throw new UnauthorizedException();
    const rows = await this.prisma.assignedChore.findMany({
      where: { familyId, kidId, ...this.dayScope(from, to) },
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    });
    const selected = new Date(from ?? new Date());
    const key = `${selected.getFullYear()}-${String(selected.getMonth() + 1).padStart(2, '0')}-${String(selected.getDate()).padStart(2, '0')}`;
    const dayStart = new Date(
      selected.getFullYear(),
      selected.getMonth(),
      selected.getDate(),
    );
    const dayEnd = new Date(
      selected.getFullYear(),
      selected.getMonth(),
      selected.getDate() + 1,
    );
    return rows
      .filter(
        (row) =>
          row.baseChoreId ||
          !Array.isArray(row.repeatSchedule) ||
          (row.dueDate < dayEnd &&
            (!row.endDate || row.endDate >= dayStart) &&
            !row.excludedDates?.includes(key)),
      )
      .map(({ aiSubmissionIds: _internal, ...row }) => {
        void _internal;
        return {
          ...row,
          aiAssessmentAvailable:
            row.aiReview &&
            row.requireProof &&
            !!row.aiChoreType &&
            !PAUSED_AI_CHORE_TYPES.has(row.aiChoreType) &&
            (this.aiService.twoTierEnabled
              ? !!STATE_LABELS[row.aiChoreType] &&
                this.aiService.isTwoTierTypeEnabled(row.aiChoreType) &&
                row.aiAttemptCount < 3
              : !row.aiAttemptCount),
        };
      });
  }

  /**
   * Lấy danh sách mẫu việc nhà (Task Templates).
   * Cung cấp gợi ý nhanh cho phụ huynh khi tạo mới việc nhà.
   */
  async getTemplates() {
    return this.prisma.taskTemplate.findMany({
      select: {
        id: true,
        title: true,
        icon: true,
        recommendedStars: true,
        aiChoreType: true,
      },
      orderBy: { id: 'asc' },
    });
  }

  /**
   * Hàm cốt lõi thực thi Database Transaction khi một việc nhà được Duyệt (Approved).
   * Đảm bảo tính toàn vẹn (ACID): Cập nhật trạng thái Chore, Cộng sao thưởng cho bé, và Ghi log giao dịch.
   * Nếu 1 trong 3 bước lỗi, toàn bộ thao tác sẽ bị Rollback.
   * @param chore Đối tượng Chore đã được tìm thấy trong DB.
   */
  private validateAiConfig(
    aiReview?: boolean,
    requireProof?: boolean,
    type?: AiChoreType | null,
  ) {
    if (aiReview && (!requireProof || !type)) {
      throw new BadRequestException(
        'AI_REVIEW_REQUIRES_PROOF_AND_SUPPORTED_TYPE',
      );
    }
  }

  private snapshot(chore: AssignedChore): Prisma.AssignedChoreWhereInput {
    // Compare status AND revision after slow inference: never approve a stale photo/task.
    return {
      id: chore.id,
      familyId: chore.familyId,
      kidId: chore.kidId,
      status: chore.status,
      updatedAt: chore.updatedAt,
      aiAttemptCount: chore.aiAttemptCount,
    };
  }

  private async transition(
    chore: AssignedChore,
    data: Prisma.AssignedChoreUpdateManyMutationInput,
    noticeId?: string,
    submittedAt?: Date,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const day = submittedAt
        ? await getPetSubmissionDay(tx, chore.familyId, submittedAt)
        : undefined;
      const changed = await tx.assignedChore.updateMany({
        where: this.snapshot(chore),
        data: {
          ...data,
          ...(submittedAt
            ? {
                submittedAt,
                submittedDeadline: chore.retryDueDate ?? chore.dueDate,
                submittedPeriod: chore.timeOfDay,
                submissionProcessingUntil: null,
                nextReminderAt: null,
              }
            : {}),
          ...(day ? { petSubmittedDay: day } : {}),
        },
      });
      if (changed.count !== 1)
        throw new ConflictException('CHORE_CHANGED_RELOAD');
      if (noticeId)
        await tx.choreReviewNotice.create({
          data: { id: noticeId, choreId: chore.id },
        });
      if (day)
        await recordPetTask(tx, chore.kidId, { day, at: submittedAt }, false);
      return tx.assignedChore.findUniqueOrThrow({ where: { id: chore.id } });
    });
  }

  private async executeApproveChoreTransaction(
    chore: AssignedChore,
    source: ReviewSource = ReviewSource.PARENT,
    metadata: Prisma.AssignedChoreUpdateManyMutationInput = {},
    submittedAt?: Date,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const day = submittedAt
        ? await getPetSubmissionDay(tx, chore.familyId, submittedAt)
        : chore.petSubmittedDay;
      const changed = await tx.assignedChore.updateMany({
        where: this.snapshot(chore),
        data: {
          ...metadata,
          status: ChoreStatus.APPROVED,
          reviewSource: source,
          parentFeedback: null,
          submissionProcessingUntil: null,
          nextReminderAt: null,
          ...(submittedAt
            ? {
                submittedAt,
                submittedDeadline: chore.retryDueDate ?? chore.dueDate,
                submittedPeriod: chore.timeOfDay,
              }
            : {}),
          ...(submittedAt ? { petSubmittedDay: day } : {}),
        },
      });
      if (changed.count !== 1)
        throw new ConflictException('CHORE_CHANGED_RELOAD');
      const awardedKid = await tx.user.update({
        where: { id: chore.kidId },
        data: {
          starBalance: { increment: chore.starsReward },
          totalStarsEarned: { increment: chore.starsReward },
        },
      });
      const earnedTransaction = await tx.transaction.create({
        data: {
          familyId: chore.familyId,
          userId: chore.kidId,
          type: TransactionType.EARN,
          amount: chore.starsReward,
          description: `Hoàn thành việc nhà: ${chore.title}`,
          referenceId: chore.id,
        },
      });
      await recordAchievement(tx, chore.kidId, chore.familyId, {
        ...choreAchievementEvidence(chore, submittedAt),
        balance: awardedKid.starBalance,
      });
      await recordAchievement(tx, chore.kidId, chore.familyId, {
        eventKey: `ledger:${earnedTransaction.id}`,
        earned: chore.starsReward,
        balance: awardedKid.starBalance,
      });
      if (day)
        await recordPetTask(tx, chore.kidId, { day, at: submittedAt }, true);
      return tx.assignedChore.findUniqueOrThrow({ where: { id: chore.id } });
    });
    // Emit only after commit; losing concurrent requests do not award stars or emit events.
    this.eventEmitter.emit('chore.approved', {
      kidId: chore.kidId,
      choreId: chore.id,
      familyId: chore.familyId,
      title: chore.title,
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
  async submitChore(
    kidId: string,
    familyId: string,
    choreId: string,
    dto: SubmitChoreDto,
  ) {
    const submittedAt = new Date();
    let chore = await this.prisma.assignedChore.findFirst({
      where: { id: choreId, familyId, kidId },
    });
    if (!chore) throw new NotFoundException('NOT_FOUND_CHORE');
    const v2 =
      (this.aiService.twoTierEnabled || !!chore.aiAttemptCount) &&
      chore.requireProof &&
      chore.aiReview &&
      !!chore.aiChoreType;
    if (
      v2 &&
      dto.submissionId &&
      chore.aiSubmissionIds?.includes(dto.submissionId)
    )
      return chore;
    if (
      chore.status !== ChoreStatus.PENDING &&
      chore.status !== ChoreStatus.REJECTED
    ) {
      throw new BadRequestException('CANNOT_SUBMIT_CHORE_IN_CURRENT_STATUS');
    }
    if (
      Array.isArray(chore.repeatSchedule) &&
      chore.repeatSchedule.length > 0
    ) {
      throw new BadRequestException('SUBMIT_CHORE_INSTANCE_NOT_TEMPLATE');
    }
    if (chore.requireProof && !dto.proofImageUrl) {
      throw new BadRequestException('BAD_REQUEST_PROOF_REQUIRED');
    }
    if (chore.penaltyEnabled) {
      if (
        chore.submissionProcessingUntil &&
        chore.submissionProcessingUntil > submittedAt
      )
        throw new ConflictException('CHORE_SUBMISSION_PROCESSING');
      // Claim before slow inference. The worker locks/CASes this same row before penalizing.
      chore = await this.transition(chore, {
        submissionProcessingUntil: new Date(submittedAt.getTime() + 120000),
      });
    }
    const kid = await this.prisma.user.findUnique({
      where: { id: kidId },
      select: { name: true },
    });
    let ai: AnalyzeImageResponse | undefined;
    const paused =
      !!chore.aiChoreType && PAUSED_AI_CHORE_TYPES.has(chore.aiChoreType);
    const supported =
      v2 &&
      !paused &&
      !!chore.aiChoreType &&
      !!STATE_LABELS[chore.aiChoreType] &&
      this.aiService.isTwoTierTypeEnabled(chore.aiChoreType);
    const assess =
      v2 &&
      this.aiService.twoTierEnabled &&
      supported &&
      dto.submissionId &&
      !dto.requestParentReview &&
      (chore.aiAttemptCount ?? 0) < 3;
    if (
      assess &&
      chore.status === ChoreStatus.PENDING &&
      chore.aiAttemptCount &&
      dto.proofImageUrl === chore.proofImageUrl
    )
      return chore.penaltyEnabled
        ? this.transition(chore, { submissionProcessingUntil: null })
        : chore;
    if (
      !paused &&
      (!v2 || assess) &&
      chore.requireProof &&
      chore.aiReview &&
      chore.aiChoreType &&
      dto.proofImageUrl
    ) {
      try {
        ai = assess
          ? await this.aiService.analyzeChoreImage(
              dto.proofImageUrl,
              chore.aiChoreType,
              dto.submissionId,
            )
          : await this.aiService.analyzeChoreImage(
              dto.proofImageUrl,
              chore.aiChoreType,
            );
      } catch {
        this.logger.warn('AI unavailable; keeping parent review available');
      }
    }
    const validScore =
      ai &&
      Number.isFinite(ai.confidence) &&
      ai.confidence >= 0 &&
      ai.confidence <= 1;
    const trusted = ai?.modelVersion === 'findkids-vision-v2' && validScore;
    const labels = chore.aiChoreType
      ? STATE_LABELS[chore.aiChoreType]
      : undefined;
    const coco =
      !!chore.aiChoreType &&
      COCO_TARGET_LABELS[chore.aiChoreType]?.includes(ai?.detectedLabel ?? '');
    const semantic =
      trusted &&
      ai?.route === 'VLM' &&
      !!labels &&
      (coco ||
        ai.detectedLabel === labels.positive ||
        ai.detectedLabel === labels.negative) &&
      ai.confidence >= this.aiService.approvalThreshold;
    const approved = v2
      ? !!(
          assess &&
          semantic &&
          ai &&
          (coco || ai.detectedLabel === labels?.positive) &&
          ai.isApproved &&
          ai.message === 'AI_APPROVED'
        )
      : !!(
          ai &&
          validScore &&
          ai.isApproved &&
          ai.message === 'AI_APPROVED' &&
          ai.confidence >= this.aiService.approvalThreshold &&
          labels &&
          ai.detectedLabel === labels.positive &&
          ai.modelVersion
        );
    const metadata: Prisma.AssignedChoreUpdateManyMutationInput = {
      proofImageUrl: dto.proofImageUrl ?? null,
      reviewSource: null,
      aiConfidence: ai && validScore ? ai.confidence : null,
      aiDetectedLabel: ai?.detectedLabel || null,
      aiModelVersion: ai?.modelVersion || null,
      aiReviewedAt: ai && validScore && ai.modelVersion ? new Date() : null,
    };
    if (assess) {
      const negative =
        trusted &&
        ai &&
        !ai.isApproved &&
        ai.message === 'AI_NOT_COMPLETED' &&
        semantic &&
        !!ai.feedback?.trim();
      if (!approved && !negative) {
        if (chore.penaltyEnabled) {
          return this.transition(
            chore,
            {
              ...metadata,
              status: ChoreStatus.WAITING_APPROVAL,
              aiRoute: 'MANUAL',
              aiFeedback:
                'AI chưa đánh giá được, bài đã được chuyển phụ huynh duyệt.',
            },
            `ai-review-${choreId}-${chore.updatedAt.getTime()}`,
            submittedAt,
          );
        }
        // No verdict: allow another request with the same ID, without spending a turn.
        return {
          ...chore,
          aiRoute: 'UNAVAILABLE',
          aiFeedback:
            'AI chưa đánh giá được, con không mất lượt. Con có thể thử lại hoặc gửi phụ huynh nhé.',
        };
      }
      const attempts = Math.min(3, (chore.aiAttemptCount ?? 0) + 1);
      this.logger.debug(
        `AI verdict submission=${dto.submissionId} attempt=${attempts} route=${ai?.route} approved=${approved}`,
      );
      Object.assign(metadata, {
        aiAttemptCount: attempts,
        aiSubmissionIds: { push: dto.submissionId },
        aiFeedback: ai?.feedback?.slice(0, 240) || null,
        aiRoute: ai?.route,
      });
      if (!approved && attempts < 3) {
        const retryDueDate = nextAwake(new Date(Date.now() + 3600000));
        return this.transition(chore, {
          ...metadata,
          status: ChoreStatus.PENDING,
          ...(chore.penaltyEnabled
            ? {
                retryDueDate,
                submittedAt: null,
                submissionProcessingUntil: null,
                penaltyVersion: { increment: 1 },
                ...resetChoreReminders(
                  retryDueDate,
                  chore.timeOfDay,
                  true,
                  new Date(),
                  true,
                ),
              }
            : {}),
        });
      }
    } else if (v2) {
      Object.assign(metadata, {
        aiRoute: 'MANUAL',
        aiFeedback: null,
        ...(dto.submissionId
          ? { aiSubmissionIds: { push: dto.submissionId } }
          : {}),
      });
    }
    // Only catch inference errors above: a failed/stale DB transition must NOT fall through.
    const noticeId =
      v2 && !approved
        ? `ai-review-${choreId}-${chore.updatedAt.getTime()}`
        : undefined;
    const result = approved
      ? await this.executeApproveChoreTransaction(
          chore,
          ReviewSource.AI,
          metadata,
          submittedAt,
        )
      : await this.transition(
          chore,
          {
            ...metadata,
            status: ChoreStatus.WAITING_APPROVAL,
            ...(!v2
              ? {
                  parentFeedback: chore.aiReview
                    ? 'Ảnh cần phụ huynh kiểm tra và duyệt.'
                    : null,
                }
              : {}),
          },
          noticeId,
          submittedAt,
        );
    this.eventsGateway.emitToFamily(familyId, 'chore_submitted', {
      choreId,
      title: chore.title,
      kidId,
      kidName: kid?.name || 'Bé',
      status: result.status,
      reviewSource: result.reviewSource,
      ...(noticeId ? { eventId: noticeId, parentId: chore.parentId } : {}),
      ...(approved ? { starsAwarded: chore.starsReward } : {}),
    });
    if (!approved) {
      this.eventEmitter.emit('chore.submitted', {
        familyId,
        kidId,
        kidName: kid?.name || 'Bé',
        title: chore.title,
      });
    }
    if (noticeId) {
      // DB intent survives a crash; enqueue without delaying the HTTP request.
      void this.deliverNotice(noticeId, result).catch(() =>
        this.logger.warn('Parent review notice pending retry'),
      );
    } else
      this.queueChorePush({
        userId: chore.parentId,
        title: approved ? 'Bé đã hoàn thành! 🌟' : 'Bé đã nộp bài! 📸',
        body: approved
          ? `AI đã duyệt việc ${chore.title}.`
          : `Phụ huynh kiểm tra việc ${chore.title} nhé!`,
        template: {
          key: approved ? 'CHORE_AUTO_APPROVED' : 'CHORE_WAITING_APPROVAL',
          params: {
            task: chore.title,
            taskCatalogId: chore.catalogTemplateId ?? '',
          },
        },
        data: {
          choreId,
          type: approved ? 'CHORE_AUTO_APPROVED' : 'CHORE_WAITING_APPROVAL',
        },
      });
    return result;
  }

  private async deliverNotice(id: string, chore: AssignedChore) {
    if (chore.status === ChoreStatus.WAITING_APPROVAL) {
      await this.notificationService.queuePush(
        {
          userId: chore.parentId,
          title: 'Bé đã nộp bài! 📸',
          body: `Phụ huynh kiểm tra việc ${chore.title} nhé!`,
          template: {
            key: 'CHORE_WAITING_APPROVAL',
            params: {
              task: chore.title,
              taskCatalogId: chore.catalogTemplateId ?? '',
            },
          },
          data: {
            choreId: chore.id,
            type: 'CHORE_WAITING_APPROVAL',
            eventId: id,
          },
        },
        id,
      );
    }
    await this.prisma.choreReviewNotice.deleteMany({ where: { id } });
  }

  private flushing = false;
  @Interval(30000)
  async retryReviewNotices() {
    if (this.flushing) return;
    this.flushing = true;
    try {
      const rows = await this.prisma.choreReviewNotice.findMany({
        take: 50,
        orderBy: { createdAt: 'asc' },
        include: { chore: true },
      });
      for (const row of rows) await this.deliverNotice(row.id, row.chore);
    } finally {
      this.flushing = false;
    }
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
    if (!familyId) throw new UnauthorizedException();
    let chore = await this.prisma.assignedChore.findFirst({
      where: { id: choreId, familyId, parentId },
    });

    if (!chore) throw new NotFoundException('NOT_FOUND_CHORE_OR_DENIED');
    if (dto.confirmCompletion) {
      if (dto.status !== 'APPROVED')
        throw new BadRequestException('BAD_REQUEST_CHORE_NOT_WAITING');
      const today = this.recurrenceDay();
      const day = this.recurrenceDay(dto.targetDate);
      if (day.start > today.start || chore.dueDate >= today.end) {
        throw new BadRequestException('INVALID_TARGET_DATE');
      }
      if (Array.isArray(chore.repeatSchedule) && chore.repeatSchedule.length) {
        if (!dto.targetDate)
          throw new BadRequestException('INVALID_TARGET_DATE');
        chore = await this.getConfirmationOccurrence(chore, day);
        choreId = chore.id;
      } else if (
        dto.targetDate &&
        (chore.dueDate < day.start || chore.dueDate >= day.end)
      ) {
        throw new BadRequestException('INVALID_TARGET_DATE');
      }
      if (chore.status === ChoreStatus.APPROVED) return chore;
      if (
        chore.status !== ChoreStatus.PENDING &&
        chore.status !== ChoreStatus.REJECTED
      ) {
        throw new ConflictException('CHORE_CHANGED_RELOAD');
      }
    } else if (chore.status !== ChoreStatus.WAITING_APPROVAL) {
      throw new BadRequestException('BAD_REQUEST_CHORE_NOT_WAITING');
    }

    if (dto.status === 'APPROVED') {
      const result = await this.executeApproveChoreTransaction(chore);
      this.eventsGateway.emitToFamily(familyId, 'chore_reviewed', {
        choreId,
        title: chore.title,
        catalogTemplateId: chore.catalogTemplateId,
        kidId: chore.kidId,
        status: 'APPROVED',
        starsAwarded: chore.starsReward,
      });
      this.queueChorePush({
        userId: chore.kidId,
        title: 'Tuyệt vời! 🎉',
        body: `Con đã được cộng ${chore.starsReward} sao cho việc ${chore.title}.`,
        template: {
          key: 'CHORE_APPROVED',
          params: {
            task: chore.title,
            taskCatalogId: chore.catalogTemplateId ?? '',
            stars: chore.starsReward,
          },
        },
        data: { choreId, type: 'CHORE_APPROVED' },
      });
      return result;
    } else {
      const retryDueDate = dto.retryDueDate ? new Date(dto.retryDueDate) : null;
      if (!retryDueDate || !validRetryDeadline(retryDueDate))
        throw new BadRequestException(
          'RETRY_DEADLINE_MUST_BE_AWAKE_AND_AT_LEAST_30_MINUTES_AHEAD',
        );
      const result = await this.transition(chore, {
        status: ChoreStatus.REJECTED,
        reviewSource: ReviewSource.PARENT,
        parentFeedback: dto.parentFeedback,
        retryDueDate,
        submittedAt: null,
        submissionProcessingUntil: null,
        penaltyVersion: { increment: 1 },
        ...resetChoreReminders(
          retryDueDate,
          chore.timeOfDay,
          chore.penaltyEnabled,
          new Date(),
          true,
        ),
      });
      this.eventsGateway.emitToFamily(familyId, 'chore_reviewed', {
        choreId,
        title: chore.title,
        catalogTemplateId: chore.catalogTemplateId,
        kidId: chore.kidId,
        status: 'REJECTED',
        feedback: dto.parentFeedback,
        retryDueDate: retryDueDate.toISOString(),
      });
      this.queueChorePush({
        userId: chore.kidId,
        title: 'Cố lên nào! 💪',
        body: `Việc ${chore.title} cần làm lại. Hạn mới: ${retryDueDate.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}. ${dto.parentFeedback ?? ''}`,
        template: {
          key: 'CHORE_REJECTED',
          params: {
            task: chore.title,
            taskCatalogId: chore.catalogTemplateId ?? '',
            deadline: retryDueDate.toLocaleString('vi-VN', {
              timeZone: 'Asia/Ho_Chi_Minh',
            }),
          },
        },
        data: {
          choreId,
          type: 'CHORE_REJECTED',
          retryDueDate: retryDueDate.toISOString(),
        },
      });
      return result;
    }
  }

  private getConfirmationOccurrence(
    chore: AssignedChore,
    day: ReturnType<ChoreService['recurrenceDay']>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(18492, 73001)`;
      const template = await tx.assignedChore.findFirst({
        where: {
          id: chore.id,
          familyId: chore.familyId,
          parentId: chore.parentId,
          baseChoreId: null,
        },
      });
      if (!template) throw new NotFoundException('NOT_FOUND_CHORE_OR_DENIED');
      const weekday = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][
        day.start.getDay()
      ];
      if (
        !Array.isArray(template.repeatSchedule) ||
        !template.repeatSchedule.includes(weekday) ||
        template.dueDate >= day.end ||
        (template.endDate && template.endDate < day.start) ||
        template.excludedDates.includes(day.key)
      ) {
        throw new BadRequestException('INVALID_TARGET_DATE');
      }
      const existing = await tx.assignedChore.findFirst({
        where: {
          familyId: template.familyId,
          parentId: template.parentId,
          baseChoreId: template.id,
          dueDate: { gte: day.start, lt: day.end },
        },
      });
      if (existing) return existing;
      return tx.assignedChore.create({
        data: {
          familyId: template.familyId,
          parentId: template.parentId,
          kidId: template.kidId,
          baseChoreId: template.id,
          title: template.title,
          catalogTemplateId: template.catalogTemplateId,
          starsReward: template.starsReward,
          timeOfDay: template.timeOfDay,
          alarmTime: template.alarmTime,
          deadlineTime: template.deadlineTime,
          penaltyEnabled: template.penaltyEnabled,
          ...resetChoreReminders(
            template.penaltyEnabled || template.deadlineTime
              ? deadlineOnDay(
                  day.start,
                  template.timeOfDay,
                  template.deadlineTime,
                )
              : new Date(day.end.getTime() - 1),
            template.timeOfDay,
            template.penaltyEnabled,
          ),
          reminderOffset: template.reminderOffset,
          requireProof: template.requireProof,
          aiReview: template.aiReview,
          aiChoreType: template.aiChoreType,
          streakTarget: template.streakTarget,
          description: template.description,
          imageUrl: template.imageUrl,
          dueDate:
            template.penaltyEnabled || template.deadlineTime
              ? deadlineOnDay(
                  day.start,
                  template.timeOfDay,
                  template.deadlineTime,
                )
              : new Date(day.end.getTime() - 1),
        },
      });
    });
  }

  /**
   * Phụ huynh xóa bỏ một công việc nhà.
   * @param parentId ID của phụ huynh.
   * @param familyId ID của gia đình.
   * @param choreId ID của việc nhà cần xóa.
   */
  async deleteChore(
    parentId: string,
    familyId: string,
    choreId: string,
    scope?: string,
    targetDate?: string,
  ) {
    const parent = await this.prisma.user.findFirst({
      where: { id: parentId, familyId, role: Role.PARENT },
    });
    if (!parent)
      throw new UnauthorizedException('UNAUTHORIZED_ONLY_PARENTS_DELETE_CHORE');

    const chore = await this.prisma.assignedChore.findFirst({
      where: { id: choreId, familyId },
    });
    if (!chore) throw new NotFoundException('Chore not found');

    const selectedScope = this.recurrenceScope(scope);
    const template = chore.baseChoreId
      ? await this.prisma.assignedChore.findFirst({
          where: { id: chore.baseChoreId, familyId },
        })
      : chore;
    const recurring =
      template &&
      Array.isArray(template.repeatSchedule) &&
      template.repeatSchedule.length > 0;
    if (!recurring) {
      if (
        chore.status === ChoreStatus.APPROVED ||
        chore.status === ChoreStatus.EXPIRED ||
        chore.status === ChoreStatus.WAITING_APPROVAL
      )
        throw new BadRequestException('CANNOT_DELETE_COMPLETED_CHORE');
      await this.prisma.assignedChore.delete({
        where: {
          id: chore.id,
          status: chore.status,
          updatedAt: chore.updatedAt,
        },
      });
    } else {
      const day = this.recurrenceDay(targetDate);
      if (selectedScope === 'SINGLE') {
        if (
          day.end <= template.dueDate ||
          (template.endDate && day.start > template.endDate)
        )
          throw new BadRequestException('TARGET_DATE_OUTSIDE_RECURRENCE');
        await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(18492, 73001)`;
          await tx.assignedChore.update({
            where: { id: template.id },
            data: { excludedDates: { push: day.key } },
          });
          await tx.assignedChore.deleteMany({
            where: {
              familyId,
              baseChoreId: template.id,
              dueDate: { gte: day.start, lt: day.end },
              status: { in: [ChoreStatus.PENDING, ChoreStatus.REJECTED] },
            },
          });
        });
      } else {
        const templateStart = new Date(
          template.dueDate.getFullYear(),
          template.dueDate.getMonth(),
          template.dueDate.getDate(),
        );
        const endDate =
          selectedScope === 'ALL'
            ? new Date(templateStart.getTime() - 1)
            : new Date(day.start.getTime() - 1);
        await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(18492, 73001)`;
          await tx.assignedChore.update({
            where: { id: template.id },
            data: { endDate },
          });
          await tx.assignedChore.deleteMany({
            where: {
              familyId,
              baseChoreId: template.id,
              dueDate: selectedScope === 'ALL' ? undefined : { gte: day.start },
              status: { in: [ChoreStatus.PENDING, ChoreStatus.REJECTED] },
            },
          });
        });
      }
    }

    this.eventsGateway.emitToFamily(familyId, 'chore_deleted', {
      id: choreId,
      templateId: template?.id ?? chore.id,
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
    scope?: string,
    targetDate?: string,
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

    if (
      chore.status === ChoreStatus.APPROVED ||
      chore.status === ChoreStatus.EXPIRED ||
      chore.status === ChoreStatus.WAITING_APPROVAL
    ) {
      throw new BadRequestException('CANNOT_EDIT_SUBMITTED_CHORE');
    }
    const nextAi = dto.aiReview ?? chore.aiReview;
    const nextProof = dto.requireProof ?? chore.requireProof;
    const nextType =
      dto.aiChoreType === undefined ? chore.aiChoreType : dto.aiChoreType;
    this.validateAiConfig(nextAi, nextProof, nextType);

    if (dto.kidId) {
      const kid = await this.prisma.user.findFirst({
        where: { id: dto.kidId, familyId, role: Role.KID },
      });
      if (!kid) throw new NotFoundException('NOT_FOUND_KID_IN_FAMILY');
    }

    const period = dto.timeOfDay ?? chore.timeOfDay;
    if (
      dto.alarmTime !== undefined ||
      dto.timeOfDay !== undefined ||
      dto.deadlineTime !== undefined ||
      dto.dueDate !== undefined
    ) {
      dto = {
        ...dto,
        alarmTime:
          normalizeChoreStartTime(period, dto.alarmTime ?? chore.alarmTime) ??
          undefined,
      };
    }
    dto = {
      ...dto,
      ...(dto.timeOfDay !== undefined ||
      dto.deadlineTime !== undefined ||
      dto.alarmTime !== undefined
        ? {
            deadlineTime: clampChoreDeadlineTime(
              period,
              dto.deadlineTime === undefined
                ? chore.deadlineTime
                : dto.deadlineTime,
              dto.alarmTime ?? chore.alarmTime,
            ),
          }
        : {}),
      // Redo deadlines are explicitly chosen by the parent and have their own policy.
      ...(chore.status !== ChoreStatus.REJECTED &&
      (dto.dueDate !== undefined ||
        dto.timeOfDay !== undefined ||
        dto.deadlineTime !== undefined ||
        dto.alarmTime !== undefined)
        ? {
            dueDate: (dto.deadlineTime !== undefined
              ? deadlineOnDay(
                  new Date(dto.dueDate ?? chore.dueDate),
                  period,
                  clampChoreDeadlineTime(
                    period,
                    dto.deadlineTime,
                    dto.alarmTime ?? chore.alarmTime,
                  ),
                )
              : clampChoreDueDate(
                  period,
                  new Date(dto.dueDate ?? chore.dueDate),
                  dto.alarmTime ?? chore.alarmTime,
                )
            ).toISOString(),
          }
        : {}),
    };
    const updateData: Partial<Omit<AssignedChore, 'repeatSchedule'>> &
      Pick<Prisma.AssignedChoreUncheckedCreateInput, 'repeatSchedule'> = {};
    if (dto.title !== undefined) updateData.title = dto.title;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.kidId !== undefined) updateData.kidId = dto.kidId;
    if (dto.starsReward !== undefined) updateData.starsReward = dto.starsReward;
    if (dto.dueDate !== undefined) updateData.dueDate = new Date(dto.dueDate);
    if (dto.timeOfDay !== undefined) updateData.timeOfDay = dto.timeOfDay;
    if (dto.alarmTime !== undefined) updateData.alarmTime = dto.alarmTime;
    if (dto.reminderOffset !== undefined)
      updateData.reminderOffset = dto.reminderOffset;
    if (dto.requireProof !== undefined)
      updateData.requireProof = dto.requireProof;
    if (dto.aiReview !== undefined) updateData.aiReview = dto.aiReview;
    if (dto.aiChoreType !== undefined) updateData.aiChoreType = dto.aiChoreType;
    if (dto.imageUrl !== undefined) updateData.imageUrl = dto.imageUrl;
    if (dto.deadlineTime !== undefined)
      updateData.deadlineTime = dto.deadlineTime;
    if (dto.penaltyEnabled !== undefined)
      updateData.penaltyEnabled = dto.penaltyEnabled;
    const effectiveDue =
      chore.retryDueDate && dto.dueDate === undefined
        ? chore.retryDueDate
        : new Date(dto.dueDate ?? chore.dueDate);
    if (dto.dueDate && chore.status === ChoreStatus.REJECTED) {
      if (!validRetryDeadline(effectiveDue))
        throw new BadRequestException('INVALID_RETRY_DEADLINE');
      updateData.retryDueDate = effectiveDue;
      delete updateData.dueDate; // Preserve the occurrence's calendar day.
    }
    Object.assign(
      updateData,
      resetChoreReminders(
        effectiveDue,
        dto.timeOfDay ?? chore.timeOfDay,
        dto.penaltyEnabled ?? chore.penaltyEnabled,
        new Date(),
        !!chore.retryDueDate,
      ),
      {
        penaltyVersion: (chore.penaltyVersion ?? 1) + 1,
        submittedAt: null,
        submissionProcessingUntil: null,
      },
    );
    if (dto.repeatSchedule !== undefined) {
      updateData.repeatSchedule = dto.repeatSchedule
        ? dto.repeatSchedule
        : Prisma.DbNull;
    }

    const selectedScope = this.recurrenceScope(scope);
    const template = chore.baseChoreId
      ? await this.prisma.assignedChore.findFirst({
          where: { id: chore.baseChoreId, familyId },
        })
      : chore;
    const recurring =
      template &&
      Array.isArray(template.repeatSchedule) &&
      template.repeatSchedule.length > 0;
    if (recurring && chore.status !== ChoreStatus.REJECTED) {
      const day = this.recurrenceDay(targetDate);
      if (selectedScope === 'SINGLE') {
        if (
          day.end <= template.dueDate ||
          (template.endDate && day.start > template.endDate)
        )
          throw new BadRequestException('TARGET_DATE_OUTSIDE_RECURRENCE');
        const dueDate =
          (dto.penaltyEnabled ?? template.penaltyEnabled) ||
          (dto.deadlineTime ?? template.deadlineTime)
            ? deadlineOnDay(
                day.start,
                dto.timeOfDay ?? template.timeOfDay,
                dto.deadlineTime === undefined
                  ? template.deadlineTime
                  : dto.deadlineTime,
              )
            : new Date(day.end.getTime() - 1);
        delete updateData.repeatSchedule;
        updateData.dueDate = dueDate;
        Object.assign(
          updateData,
          resetChoreReminders(
            dueDate,
            dto.timeOfDay ?? template.timeOfDay,
            dto.penaltyEnabled ?? template.penaltyEnabled,
          ),
        );
        const updated = await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(18492, 73001)`;
          const currentTemplate = await tx.assignedChore.findUniqueOrThrow({
            where: { id: template.id },
          });
          const instance = await tx.assignedChore.findFirst({
            where: {
              familyId,
              baseChoreId: template.id,
              dueDate: { gte: day.start, lt: day.end },
            },
          });
          if (instance && instance.status !== ChoreStatus.PENDING)
            throw new BadRequestException('CANNOT_EDIT_SUBMITTED_CHORE');
          if (currentTemplate.excludedDates.includes(day.key))
            await tx.assignedChore.update({
              where: { id: template.id },
              data: {
                excludedDates: currentTemplate.excludedDates.filter(
                  (d) => d !== day.key,
                ),
              },
            });
          if (instance)
            return tx.assignedChore.update({
              where: {
                id: instance.id,
                status: 'PENDING',
                updatedAt: instance.updatedAt,
              },
              data: {
                ...updateData,
                penaltyVersion: instance.penaltyVersion + 1,
              },
            });
          return tx.assignedChore.create({
            data: {
              familyId,
              parentId: template.parentId,
              kidId: template.kidId,
              title: template.title,
              catalogTemplateId: template.catalogTemplateId,
              starsReward: template.starsReward,
              timeOfDay: template.timeOfDay,
              alarmTime: template.alarmTime,
              reminderOffset: template.reminderOffset,
              streakTarget: template.streakTarget,
              requireProof: template.requireProof,
              aiReview: template.aiReview,
              aiChoreType: template.aiChoreType,
              description: template.description,
              imageUrl: template.imageUrl,
              baseChoreId: template.id,
              dueDate,
              repeatSchedule: Prisma.DbNull,
              ...updateData,
              penaltyVersion: 1,
              penaltyEnabled: dto.penaltyEnabled ?? template.penaltyEnabled,
              deadlineTime:
                dto.deadlineTime === undefined
                  ? template.deadlineTime
                  : dto.deadlineTime,
            },
          });
        });
        this.eventsGateway.emitToFamily(familyId, 'chore_updated', {
          id: updated.id,
          templateId: template.id,
          scope: selectedScope,
          targetDate: day.key,
        });
        return updated;
      }
      if (selectedScope === 'ALL_FOLLOWING') {
        if (
          day.end <= template.dueDate ||
          (template.endDate && day.start > template.endDate)
        )
          throw new BadRequestException('INVALID_RECURRENCE_SPLIT_DATE');
        const updated = await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(18492, 73001)`;
          const protectedOccurrences = await tx.assignedChore.findMany({
            where: {
              familyId,
              baseChoreId: template.id,
              dueDate: { gte: day.start },
              status: {
                in: [
                  ChoreStatus.APPROVED,
                  ChoreStatus.WAITING_APPROVAL,
                  ChoreStatus.EXPIRED,
                ],
              },
            },
            select: { dueDate: true },
          });
          const preservedDays = protectedOccurrences.map((item) => {
            const date = item.dueDate;
            return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
          });
          await tx.assignedChore.update({
            where: { id: template.id },
            data: { endDate: new Date(day.start.getTime() - 1) },
          });
          await tx.assignedChore.deleteMany({
            where: {
              familyId,
              baseChoreId: template.id,
              dueDate: { gte: day.start },
              status: { in: [ChoreStatus.PENDING, ChoreStatus.REJECTED] },
            },
          });
          return tx.assignedChore.create({
            data: {
              familyId,
              parentId: template.parentId,
              kidId: template.kidId,
              title: template.title,
              catalogTemplateId: template.catalogTemplateId,
              starsReward: template.starsReward,
              timeOfDay: template.timeOfDay,
              alarmTime: template.alarmTime,
              reminderOffset: template.reminderOffset,
              streakTarget: template.streakTarget,
              requireProof: template.requireProof,
              aiReview: template.aiReview,
              aiChoreType: template.aiChoreType,
              description: template.description,
              imageUrl: template.imageUrl,
              repeatSchedule: template.repeatSchedule as Prisma.InputJsonValue,
              endDate: template.endDate,
              excludedDates: [
                ...new Set([
                  ...template.excludedDates.filter((d) => d >= day.key),
                  ...preservedDays,
                ]),
              ],
              ...updateData,
              dueDate: day.start,
              penaltyVersion: 1,
              penaltyEnabled: dto.penaltyEnabled ?? template.penaltyEnabled,
              deadlineTime:
                dto.deadlineTime === undefined
                  ? template.deadlineTime
                  : dto.deadlineTime,
            },
          });
        });
        this.eventsGateway.emitToFamily(familyId, 'chore_updated', {
          id: updated.id,
          templateId: template.id,
          scope: selectedScope,
          targetDate: day.key,
        });
        return updated;
      }
      // ALL changes the template and pending instances; approved history is immutable.
      const {
        repeatSchedule: _schedule,
        dueDate: _date,
        ...instanceData
      } = updateData;
      void _schedule;
      void _date;
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(18492, 73001)`;
        const updated = await tx.assignedChore.update({
          where: { id: template.id },
          data: updateData,
        });
        const pending = await tx.assignedChore.findMany({
          where: {
            familyId,
            baseChoreId: template.id,
            status: ChoreStatus.PENDING,
          },
        });
        for (const occurrence of pending) {
          const enabled = dto.penaltyEnabled ?? occurrence.penaltyEnabled;
          const timeOfDay = dto.timeOfDay ?? occurrence.timeOfDay;
          const deadlineTime =
            dto.deadlineTime === undefined
              ? occurrence.deadlineTime
              : dto.deadlineTime;
          const dueDate =
            enabled || deadlineTime
              ? deadlineOnDay(occurrence.dueDate, timeOfDay, deadlineTime)
              : occurrence.dueDate;
          await tx.assignedChore.updateMany({
            where: {
              id: occurrence.id,
              status: 'PENDING',
              updatedAt: occurrence.updatedAt,
            },
            data: {
              ...instanceData,
              dueDate,
              penaltyVersion: occurrence.penaltyVersion + 1,
              ...resetChoreReminders(dueDate, timeOfDay, enabled),
            },
          });
        }
        return updated;
      });
      this.eventsGateway.emitToFamily(familyId, 'chore_updated', {
        id: updated.id,
        templateId: template.id,
        scope: selectedScope,
      });
      return updated;
    }

    const updated = await this.transition(chore, updateData);
    if (
      chore.penaltyEnabled ||
      updated.penaltyEnabled ||
      updated.retryDueDate
    ) {
      const deadline = (updated.retryDueDate ?? updated.dueDate).toLocaleString(
        'vi-VN',
        { timeZone: 'Asia/Ho_Chi_Minh' },
      );
      this.queueChorePush({
        userId: updated.kidId,
        title: 'Nhiệm vụ đã được cập nhật',
        body: `Hạn mới cho ${updated.title}: ${deadline}.`,
        template: {
          key: 'CHORE_DEADLINE_UPDATED',
          params: { task: updated.title, deadline },
        },
        data: {
          choreId: updated.id,
          type: 'CHORE_DEADLINE_UPDATED',
          eventId: `chore-policy-${updated.id}-${updated.penaltyVersion}`,
        },
      });
    }
    this.eventsGateway.emitToFamily(familyId, 'chore_updated', {
      id: updated.id,
    });
    return updated;
  }
}
