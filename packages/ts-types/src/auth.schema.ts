import { z } from 'zod';

export const LanguageSchema = z.enum(['vi', 'en']);
export type Language = z.infer<typeof LanguageSchema>;

export const UpdateLanguageSchema = z.object({
  language: LanguageSchema,
  initialize: z.boolean().optional(),
});

export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  birthday: z.string().datetime().optional(),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const ParentAliasSchema = z.string().trim().min(1).max(40);

export const UpdateParentProfileSchema = z.object({
  fullName: z.string().trim().min(1).max(100),
  parentAlias: ParentAliasSchema.nullable(),
});

export type UpdateParentProfileDtoType = z.infer<typeof UpdateParentProfileSchema>;

export const SocialLoginSchema = z.object({
  provider: z.enum(['GOOGLE', 'APPLE']),
  token: z.string().min(1, 'Token is required'),
  deviceToken: z.string().optional(),
  birthday: z.string().datetime().optional(), // For new users on social login
});

export const CreateInviteCodeSchema = z.object({
  userId: z.string().uuid('Invalid user ID'),
});

export const JoinFamilySchema = z.object({
  inviteCode: z.string().length(6, 'Invite code must be exactly 6 characters'),
  deviceToken: z.string().optional(),
});

export const LinkSocialSchema = z.object({
  provider: z.enum(['GOOGLE', 'APPLE']),
  token: z.string().min(1, 'Token is required'),
});

export const ParentPinSchema = z.object({
  pin: z
    .string()
    .length(4, 'PIN must be exactly 4 digits')
    .regex(/^\d+$/, 'PIN must contain only numbers'),
});

export const SendOtpSchema = z.object({
  email: z.string().email('Invalid email format'),
});

export const VerifyOtpSchema = z.object({
  email: z.string().email(),
  otpCode: z.string().length(6, 'OTP must be exactly 6 digits'),
});

export type RegisterDtoType = z.infer<typeof RegisterSchema>;
export type LoginDtoType = z.infer<typeof LoginSchema>;
export type SocialLoginDtoType = z.infer<typeof SocialLoginSchema>;
export type CreateInviteCodeDtoType = z.infer<typeof CreateInviteCodeSchema>;
export type JoinFamilyDtoType = z.infer<typeof JoinFamilySchema>;
export type LinkSocialDtoType = z.infer<typeof LinkSocialSchema>;
export type ParentPinDtoType = z.infer<typeof ParentPinSchema>;
export type SendOtpDtoType = z.infer<typeof SendOtpSchema>;
export type VerifyOtpDtoType = z.infer<typeof VerifyOtpSchema>;
