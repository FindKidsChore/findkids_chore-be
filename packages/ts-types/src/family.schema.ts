import { z } from "zod";
import { ParentAliasSchema } from "./auth.schema";

const BirthdaySchema = z
  .string()
  .date()
  .refine(
    (date) => date <= new Date().toISOString().slice(0, 10),
    "Birthday cannot be in the future",
  );

export const UpdateKidProfileSchema = z.object({
  fullName: z.string().trim().min(1).max(100).optional(),
  avatarUrl: z.string().url().optional(),
  birthday: BirthdaySchema.optional(),
  isVoiceOver: z.boolean().optional(),
  allowProofPhotoUpload: z
    .boolean()
    .optional()
    .describe(
      "Allow the child to select chore proof photos from the device library",
    ),
});

export type UpdateKidProfileDtoType = z.infer<typeof UpdateKidProfileSchema>;

export const UpdateFamilySchema = z.object({
  name: z.string().min(2).optional(),
});

export type UpdateFamilyDtoType = z.infer<typeof UpdateFamilySchema>;

export const CreateFamilyMemberSchema = z.object({
  name: z.string().min(1, "Name is required"),
  role: z.enum(["PARENT", "KID"]),
  birthday: z.string().datetime(),
  avatarUrl: z.string().url().optional(),
  parentAlias: ParentAliasSchema.optional(),
});

export type CreateFamilyMemberDtoType = z.infer<
  typeof CreateFamilyMemberSchema
>;

export const FamilyParentProfileSchema = z.object({
  name: z.string().trim().min(1).max(100),
  avatarUrl: z.string().url().optional(),
  birthday: BirthdaySchema.nullable(),
  parentAlias: ParentAliasSchema.nullable(),
});
export type FamilyParentProfileDtoType = z.infer<
  typeof FamilyParentProfileSchema
>;
