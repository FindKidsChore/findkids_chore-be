import { z } from 'zod';

export const UpdateKidProfileSchema = z.object({
  fullName: z.string().optional(),
  avatarUrl: z.string().optional(),
});

export type UpdateKidProfileDtoType = z.infer<typeof UpdateKidProfileSchema>;
