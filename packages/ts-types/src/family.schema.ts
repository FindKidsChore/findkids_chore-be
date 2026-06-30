import { z } from 'zod';

export const UpdateKidProfileSchema = z.object({
  fullName: z.string().optional(),
  avatarUrl: z.string().optional(),
});

export type UpdateKidProfileDtoType = z.infer<typeof UpdateKidProfileSchema>;

export const UpdateFamilySchema = z.object({
  name: z.string().min(2).optional(),
});

export type UpdateFamilyDtoType = z.infer<typeof UpdateFamilySchema>;
