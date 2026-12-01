import { z } from 'zod';
import { ParentAliasSchema } from './auth.schema';

export const UpdateKidProfileSchema = z.object({
  fullName: z.string().optional(),
  avatarUrl: z.string().optional(),
  isVoiceOver: z.boolean().optional(),
});

export type UpdateKidProfileDtoType = z.infer<typeof UpdateKidProfileSchema>;

export const UpdateFamilySchema = z.object({
  name: z.string().min(2).optional(),
});

export type UpdateFamilyDtoType = z.infer<typeof UpdateFamilySchema>;

export const CreateFamilyMemberSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  role: z.enum(['PARENT', 'KID']),
  birthday: z.string().datetime(),
  avatarUrl: z.string().url().optional(),
  parentAlias: ParentAliasSchema.optional(),
});

export type CreateFamilyMemberDtoType = z.infer<typeof CreateFamilyMemberSchema>;
