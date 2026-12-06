import { createZodDto } from 'nestjs-zod';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  RegisterSchema,
  LoginSchema,
  SocialLoginSchema,
  CreateInviteCodeSchema,
  JoinFamilySchema,
  LinkSocialSchema,
  ParentPinSchema,
  SendOtpSchema,
  VerifyOtpSchema,
  UpdateParentProfileSchema,
  UpdateLanguageSchema,
} from '@findkids/ts-types';

export class RegisterDto extends createZodDto(RegisterSchema) {}
export class LoginDto extends createZodDto(LoginSchema) {}
export class SocialLoginDto extends createZodDto(SocialLoginSchema) {}
export class CreateInviteCodeDto extends createZodDto(CreateInviteCodeSchema) {}
export class JoinFamilyDto extends createZodDto(JoinFamilySchema) {}
export class LinkSocialDto extends createZodDto(LinkSocialSchema) {}
export class ParentPinDto extends createZodDto(ParentPinSchema) {}
export class SendOtpDto extends createZodDto(SendOtpSchema) {}
export class VerifyOtpDto extends createZodDto(VerifyOtpSchema) {}
export class UpdateParentProfileDto extends createZodDto(
  UpdateParentProfileSchema,
) {}

export class UpdateLanguageDto extends createZodDto(UpdateLanguageSchema) {}

export class LanguageDto {
  @ApiProperty({ type: String, enum: ['vi', 'en'] })
  language: string;
}

export class AuthUserDto {
  @ApiProperty({ example: 'uuid-1234' })
  id: string;

  @ApiPropertyOptional({ example: 'user@example.com' })
  email?: string;

  @ApiProperty({ example: 'John Doe' })
  fullName: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Mẹ' })
  parentAlias?: string | null;

  @ApiPropertyOptional({ type: String, enum: ['vi', 'en'], nullable: true })
  language?: string | null;

  @ApiProperty({ example: 'PARENT' })
  role: string;

  @ApiPropertyOptional({ example: 'family-uuid' })
  familyId?: string;

  @ApiPropertyOptional({ example: 'https://avatar.url/image.png' })
  avatarUrl?: string;

  @ApiPropertyOptional({ example: true })
  isNewUser?: boolean;

  @ApiPropertyOptional({ example: false })
  isVoiceOver?: boolean;

  @ApiPropertyOptional({
    type: Boolean,
    example: false,
    description: 'Allow selecting chore proof photos from the device library',
  })
  allowProofPhotoUpload?: boolean;

  @ApiPropertyOptional({ example: 'ACTIVE' })
  status?: string;
}

export class LoginResponseDto {
  @ApiProperty({ example: 'eyJhbGci...' })
  accessToken: string;

  @ApiProperty({ type: () => AuthUserDto })
  user: AuthUserDto;
}

export class RegisterResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({ example: 'User registered. OTP sent to email.' })
  message: string;

  @ApiProperty({ example: 'uuid-1234' })
  userId: string;
}

export class InviteCodeResponseDto {
  @ApiProperty({ example: '123456' })
  inviteCode: string;

  @ApiProperty({ example: '2026-10-01T00:00:00.000Z' })
  expiresAt: Date;

  @ApiProperty({ example: 'user-uuid' })
  userId: string;
}
