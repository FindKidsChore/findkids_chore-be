import { z } from 'zod';

// TimeOfDay matches Prisma enum
export const TimeOfDayEnum = z.enum(['MORNING', 'AFTERNOON', 'EVENING', 'ANYTIME']);

export const AiChoreTypeEnum = z.enum([
  'MAKE_BED', 'CLEAN_ROOM', 'FOLD_CLOTHES', 'CLEAN_DESK',
  'FEED_PET', 'WASH_DISHES', 'TAKE_OUT_TRASH',
]);

export const CreateChoreSchema = z.object({
  title: z.string().min(2, 'Title is required'),
  kidId: z.string().uuid('kidId must be a valid UUID'),
  starsReward: z.number().int().min(1, 'Stars reward must be at least 1'),
  dueDate: z.string().datetime('dueDate must be a valid ISO Date'),
  timeOfDay: TimeOfDayEnum.optional().default('ANYTIME'),
  alarmTime: z.string().optional(),
  reminderOffset: z.number().int().optional().default(10),
  requireProof: z.boolean().optional().default(false),
  aiReview: z.boolean().optional().default(false),
  aiChoreType: AiChoreTypeEnum.nullable().optional(),
  repeatSchedule: z
    .array(z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']))
    .optional(),
  description: z.string().optional(),
  imageUrl: z.string().optional(),
});

export const UpdateChoreSchema = CreateChoreSchema.partial();
export const CreateCatalogChoreSchema = CreateChoreSchema.extend({
  catalogTemplateId: z.string().max(100).optional(),
});

export const SubmitChoreSchema = z.object({
  submissionId: z.string().uuid().optional(),
  requestParentReview: z.boolean().optional(),
  proofImageUrl: z.string().url().optional(),
});

export const ReviewChoreSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  parentFeedback: z.string().optional(),
});

export type CreateChoreDtoType = z.infer<typeof CreateChoreSchema>;
export type UpdateChoreDtoType = z.infer<typeof UpdateChoreSchema>;
export type SubmitChoreDtoType = z.infer<typeof SubmitChoreSchema>;
export type ReviewChoreDtoType = z.infer<typeof ReviewChoreSchema>;
