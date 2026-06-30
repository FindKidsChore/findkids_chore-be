import { z } from 'zod';

export const CheckInSchema = z.object({
  isRetroactive: z.boolean().optional().default(false),
});
export type CheckInDtoType = z.infer<typeof CheckInSchema>;

export const CheckLevelSchema = z.object({
  childId: z.string().uuid(),
});
export type CheckLevelDtoType = z.infer<typeof CheckLevelSchema>;
