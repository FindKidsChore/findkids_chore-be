import { z } from "zod";

// TimeOfDay matches Prisma enum
export const TimeOfDayEnum = z.enum([
  "MORNING",
  "AFTERNOON",
  "EVENING",
  "ANYTIME",
]);

export const AiChoreTypeEnum = z.enum([
  "MAKE_BED",
  "CLEAN_ROOM",
  "FOLD_CLOTHES",
  "CLEAN_DESK",
  "FEED_PET",
  "WASH_DISHES",
  "TAKE_OUT_TRASH",
]);

export const CreateChoreSchema = z.object({
  title: z.string().min(2, "Title is required"),
  kidId: z.string().uuid("kidId must be a valid UUID"),
  starsReward: z.number().int().min(1, "Stars reward must be at least 1"),
  dueDate: z.string().datetime("dueDate must be a valid ISO Date"),
  timeOfDay: TimeOfDayEnum.optional().default("ANYTIME"),
  alarmTime: z
    .string()
    .describe(
      "Vietnam start reminder time. Outside the selected period, resets to its start: MORNING 08:00, AFTERNOON 12:00, EVENING 18:00. Latest start allowing 30 minutes: MORNING 11:30, AFTERNOON 17:30, EVENING 20:30, ANYTIME 23:29; later in-period starts clamp to this limit. Empty disables the reminder.",
    )
    .optional(),
  deadlineTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .describe(
      "Custom Vietnam time. At least 30 minutes after the normalized alarmTime; earlier choices become alarmTime + 30 minutes. Capped at period end: MORNING 12:00, AFTERNOON 18:00, EVENING 21:00, ANYTIME 23:59; no next-day rollover. Without alarmTime, only the period limit applies.",
    )
    .nullable()
    .optional(),
  penaltyEnabled: z.boolean().optional(),
  reminderOffset: z.number().int().optional().default(10),
  requireProof: z.boolean().optional().default(false),
  aiReview: z.boolean().optional().default(false),
  aiChoreType: AiChoreTypeEnum.nullable().optional(),
  repeatSchedule: z
    .array(z.enum(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]))
    .optional(),
  description: z.string().optional(),
  imageUrl: z.string().optional(),
});

export const UpdateChoreSchema = CreateChoreSchema.partial();
export const CreateCatalogChoreSchema = CreateChoreSchema.extend({
  catalogTemplateId: z.string().max(100).optional(),
});

export const CreateChoreBatchSchema = CreateCatalogChoreSchema.omit({
  kidId: true,
})
  .extend({
    requestId: z.string().uuid(),
    kidIds: z
      .array(
        z
          .string()
          .uuid()
          .transform((id) => id.toLowerCase()),
      )
      .min(1)
      .max(50),
  })
  .refine(({ kidIds }) => new Set(kidIds).size === kidIds.length, {
    path: ["kidIds"],
    message: "Choose each child only once",
  });

export type CreateChoreBatchDtoType = z.infer<typeof CreateChoreBatchSchema>;

export const SubmitChoreSchema = z.object({
  submissionId: z.string().uuid().optional(),
  requestParentReview: z.boolean().optional(),
  proofImageUrl: z.string().url().optional(),
});

export const ReviewChoreSchema = z
  .object({
    status: z.enum(["APPROVED", "REJECTED"]),
    parentFeedback: z.string().optional(),
    retryDueDate: z.string().datetime().optional(),
    confirmCompletion: z.literal(true).optional(),
    targetDate: z.string().date().optional(),
  })
  .refine(
    ({ status, confirmCompletion, targetDate }) => {
      return (
        (!confirmCompletion || status === "APPROVED") &&
        (!targetDate || confirmCompletion === true)
      );
    },
    {
      message: "Direct confirmation requires approval",
    },
  );

export type CreateChoreDtoType = z.infer<typeof CreateChoreSchema>;
export type UpdateChoreDtoType = z.infer<typeof UpdateChoreSchema>;
export type SubmitChoreDtoType = z.infer<typeof SubmitChoreSchema>;
export type ReviewChoreDtoType = z.infer<typeof ReviewChoreSchema>;
