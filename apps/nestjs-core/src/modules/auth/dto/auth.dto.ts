import { createZodDto } from 'nestjs-zod';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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

export class RegisterDto extends createZodDto(RegisterSchema) { }
export class LoginDto extends createZodDto(LoginSchema) { }
export class SocialLoginDto extends createZodDto(SocialLoginSchema) { }
export class CreateInviteCodeDto extends createZodDto(CreateInviteCodeSchema) { }
export class ParentJoinDto extends createZodDto(ParentJoinSchema) { }
export class KidJoinDto extends createZodDto(KidJoinSchema) { }
export class ParentPinDto extends createZodDto(ParentPinSchema) { }
export class SendOtpDto extends createZodDto(SendOtpSchema) { }
export class VerifyOtpDto extends createZodDto(VerifyOtpSchema) { }

export class AuthUserDto {
  @ApiProperty({ example: 'uuid-1234' })
  id: string;

  @ApiPropertyOptional({ example: 'user@example.com' })
  email?: string;

  @ApiProperty({ example: 'John Doe' })
  fullName: string;

  @ApiProperty({ example: 'PARENT' })
  role: string;

  @ApiPropertyOptional({ example: 'family-uuid' })
  familyId?: string;

  @ApiPropertyOptional({ example: 'https://avatar.url/image.png' })
  avatarUrl?: string;

  @ApiPropertyOptional({ example: true })
  isNewUser?: boolean;
}

export class LoginResponseDto {
  @ApiProperty({ example: 'eyJhbGci...' })
  accessToken: string;

  @ApiProperty({ example: 'eyJhbGci...' })
  refreshToken: string;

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

  @ApiPropertyOptional({ example: 'kid-uuid' })
  childId?: string;
}

export class ParentJoinResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({ example: 'family-uuid' })
  familyId: string;
}
