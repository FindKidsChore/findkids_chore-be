import { z } from 'zod';

export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const SocialLoginSchema = z.object({
  provider: z.enum(['GOOGLE', 'APPLE']),
  token: z.string().min(1, 'Token is required'),
  deviceToken: z.string().optional(),
});

export const CreateInviteCodeSchema = z.object({
  childName: z.string().min(2, 'Child name must be at least 2 characters'),
});

export const ParentJoinSchema = z.object({
  inviteCode: z.string().length(6, 'Invite code must be exactly 6 characters'),
});

export const KidJoinSchema = z.object({
  inviteCode: z.string().length(6, 'Invite code must be exactly 6 characters'),
  deviceToken: z.string().optional(),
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
export type ParentJoinDtoType = z.infer<typeof ParentJoinSchema>;
export type KidJoinDtoType = z.infer<typeof KidJoinSchema>;
export type ParentPinDtoType = z.infer<typeof ParentPinSchema>;
export type SendOtpDtoType = z.infer<typeof SendOtpSchema>;
export type VerifyOtpDtoType = z.infer<typeof VerifyOtpSchema>;
