import { createZodDto } from 'nestjs-zod';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  UpdateKidProfileSchema,
  UpdateFamilySchema,
  CreateFamilyMemberSchema,
} from '@findkids/ts-types';

export class UpdateKidProfileDto extends createZodDto(UpdateKidProfileSchema) {}
export class UpdateFamilyDto extends createZodDto(UpdateFamilySchema) {}
export class CreateFamilyMemberDto extends createZodDto(
  CreateFamilyMemberSchema,
) {}

export class FamilyMemberDto {
  @ApiProperty({ example: 'uuid-1234' })
  id: string;

  @ApiProperty({ example: 'John Doe' })
  name: string;

  @ApiPropertyOptional({ example: 'Mẹ' })
  displayName?: string;

  @ApiProperty({ example: 'PARENT' })
  role: string;

  @ApiPropertyOptional({ example: 'https://avatar.url/image.png' })
  avatarUrl?: string;

  @ApiPropertyOptional({ example: 50 })
  stars?: number;

  @ApiPropertyOptional({ example: 'PENDING' })
  status?: string;

  @ApiPropertyOptional({ example: false })
  isVoiceOver?: boolean;
}

export class FamilyDetailsResponseDto {
  @ApiProperty({ example: 'family-uuid' })
  id: string;

  @ApiProperty({ example: 'Smith Family' })
  name: string;

  @ApiPropertyOptional({ example: '123456' })
  inviteCode?: string;

  @ApiProperty({ type: [FamilyMemberDto] })
  members: FamilyMemberDto[];
}

export class SuccessResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiPropertyOptional({ example: 'Operation completed' })
  message?: string;
}
