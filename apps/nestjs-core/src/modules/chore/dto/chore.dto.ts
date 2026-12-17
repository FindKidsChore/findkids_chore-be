import { AiChoreType, ReviewSource, ChoreStatus } from '@prisma/client';
import { createZodDto } from 'nestjs-zod';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CreateCatalogChoreSchema,
  CreateChoreBatchSchema,
  UpdateChoreSchema,
  SubmitChoreSchema,
  ReviewChoreSchema,
} from '@findkids/ts-types';

export class CreateChoreDto extends createZodDto(CreateCatalogChoreSchema) {}
export class CreateChoreBatchDto extends createZodDto(CreateChoreBatchSchema) {}

export class ChoreBatchResultDto {
  @ApiProperty({ type: Number, example: 3 })
  assignedCount: number;
}
export class UpdateChoreDto extends createZodDto(UpdateChoreSchema) {}
export class SubmitChoreDto extends createZodDto(SubmitChoreSchema) {}
export class ReviewChoreDto extends createZodDto(ReviewChoreSchema) {}

export class ChoreDto {
  @ApiProperty({ type: Boolean }) penaltyEnabled: boolean;
  @ApiPropertyOptional({ type: String, nullable: true, example: '18:30' })
  deadlineTime?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  retryDueDate?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  submittedAt?: string | null;
  @ApiProperty({ type: Number }) reminderCount: number;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  lastReminderAt?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  nextReminderAt?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  penaltyEligibleAt?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  penalizedAt?: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) penaltyPlanned?:
    number | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) penaltyActual?:
    number | null;
  @ApiPropertyOptional({ type: String, nullable: true }) catalogTemplateId?:
    string | null;
  @ApiPropertyOptional({ type: Boolean }) aiAssessmentAvailable?: boolean;
  @ApiPropertyOptional({ type: Number }) aiAttemptCount?: number;
  @ApiPropertyOptional({ type: String, nullable: true }) aiFeedback?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) aiRoute?:
    string | null;
  @ApiPropertyOptional({
    enum: AiChoreType,
    enumName: 'AiChoreType',
    nullable: true,
  })
  aiChoreType?: AiChoreType | null;
  @ApiPropertyOptional({
    enum: ReviewSource,
    enumName: 'ReviewSource',
    nullable: true,
  })
  reviewSource?: ReviewSource | null;
  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 1, nullable: true })
  aiConfidence?: number | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  aiDetectedLabel?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  aiModelVersion?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  aiReviewedAt?: string | null;
  @ApiProperty() requireProof: boolean;
  @ApiProperty() aiReview: boolean;
  @ApiPropertyOptional({ type: String, nullable: true }) proofImageUrl?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) parentFeedback?:
    string | null;
  @ApiProperty({ format: 'date-time' }) dueDate: string;
  @ApiProperty() kidId: string;
  @ApiPropertyOptional({ type: String, nullable: true }) baseChoreId?:
    string | null;
  @ApiPropertyOptional({ type: [String], nullable: true }) repeatSchedule?:
    string[] | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  endDate?: string | null;
  @ApiPropertyOptional({ type: [String] }) excludedDates?: string[];
  @ApiPropertyOptional() timeOfDay?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) alarmTime?:
    string | null;

  @ApiProperty({ example: 'uuid' })
  id: string;
  @ApiProperty({ example: 'Lau nhà' })
  title: string;
  @ApiPropertyOptional({ example: 'Lau sạch các phòng' })
  description?: string;
  @ApiPropertyOptional({ example: 'https://example.com/icon.png' })
  imageUrl?: string;
  @ApiProperty({ example: 10 })
  reminderOffset: number;
  @ApiProperty({ example: 10 })
  starsReward: number;
  @ApiProperty({
    example: 'PENDING',
    enum: ChoreStatus,
    enumName: 'ChoreStatus',
  })
  status: string;
  @ApiPropertyOptional({
    example: { id: 'uuid', name: 'Bé Na', avatarUrl: 'url' },
  })
  kid?: {
    id: string;
    name: string;
    avatarUrl?: string;
  };
}

export class ChoreTemplateDto {
  @ApiProperty({ example: 'uuid' })
  id: string;
  @ApiProperty({ example: 'Lau nhà' })
  title: string;
  @ApiProperty({ example: 'https://img.icons8.com/color/96/000000/broom.png' })
  icon: string;
  @ApiProperty({ example: 2 })
  recommendedStars: number;
  @ApiPropertyOptional({
    enum: AiChoreType,
    enumName: 'AiChoreType',
    nullable: true,
  })
  aiChoreType?: AiChoreType | null;
}
