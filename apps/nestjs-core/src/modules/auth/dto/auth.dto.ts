import { createZodDto } from 'nestjs-zod';
import {
  RegisterSchema,
  LoginSchema,
  SocialLoginSchema,
  CreateInviteCodeSchema,
  ParentJoinSchema,
  KidJoinSchema,
  ParentPinSchema,
  SendOtpSchema,
  VerifyOtpSchema,
} from '@findkids/ts-types';

export class RegisterDto extends createZodDto(RegisterSchema) {}
export class LoginDto extends createZodDto(LoginSchema) {}
export class SocialLoginDto extends createZodDto(SocialLoginSchema) {}
export class CreateInviteCodeDto extends createZodDto(CreateInviteCodeSchema) {}
export class ParentJoinDto extends createZodDto(ParentJoinSchema) {}
export class KidJoinDto extends createZodDto(KidJoinSchema) {}
export class ParentPinDto extends createZodDto(ParentPinSchema) {}
export class SendOtpDto extends createZodDto(SendOtpSchema) {}
export class VerifyOtpDto extends createZodDto(VerifyOtpSchema) {}
