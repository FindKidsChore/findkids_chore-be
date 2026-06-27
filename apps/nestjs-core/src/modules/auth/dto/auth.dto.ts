import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

const SocialLoginSchema = z.object({
  provider: z.enum(['GOOGLE', 'APPLE']),
  token: z.string().min(1, 'Token is required'),
  deviceToken: z.string().optional(),
});
export class SocialLoginDto extends createZodDto(SocialLoginSchema) {}

const CreateInviteCodeSchema = z.object({
  childName: z.string().min(2, 'Child name must be at least 2 characters'),
});
export class CreateInviteCodeDto extends createZodDto(CreateInviteCodeSchema) {}

const ParentJoinSchema = z.object({
  inviteCode: z.string().length(6, 'Invite code must be exactly 6 characters'),
});
export class ParentJoinDto extends createZodDto(ParentJoinSchema) {}

const KidJoinSchema = z.object({
  inviteCode: z.string().length(6, 'Invite code must be exactly 6 characters'),
  deviceToken: z.string().optional(),
});
export class KidJoinDto extends createZodDto(KidJoinSchema) {}

const ParentPinSchema = z.object({
  pin: z
    .string()
    .length(4, 'PIN must be exactly 4 digits')
    .regex(/^\d+$/, 'PIN must contain only numbers'),
});
export class ParentPinDto extends createZodDto(ParentPinSchema) {}
