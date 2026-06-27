import { createZodDto } from 'nestjs-zod';
import {
  SocialLoginSchema,
  CreateInviteCodeSchema,
  ParentJoinSchema,
  KidJoinSchema,
  ParentPinSchema,
} from '@findkids/ts-types';

export class SocialLoginDto extends createZodDto(SocialLoginSchema) {}
export class CreateInviteCodeDto extends createZodDto(CreateInviteCodeSchema) {}
export class ParentJoinDto extends createZodDto(ParentJoinSchema) {}
export class KidJoinDto extends createZodDto(KidJoinSchema) {}
export class ParentPinDto extends createZodDto(ParentPinSchema) {}
