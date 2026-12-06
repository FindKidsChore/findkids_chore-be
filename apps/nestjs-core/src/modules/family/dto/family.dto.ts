import { createZodDto } from 'nestjs-zod';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  UpdateKidProfileSchema,
  UpdateFamilySchema,
  CreateFamilyMemberSchema,
  FamilyParentProfileSchema,
} from '@findkids/ts-types';

export class UpdateKidProfileDto extends createZodDto(UpdateKidProfileSchema) {}
export class UpdateFamilyDto extends createZodDto(UpdateFamilySchema) {}
export class FamilyParentProfileDto extends createZodDto(
  FamilyParentProfileSchema,
) {}

export class FamilyParentProfileResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  birthday: string | null;

  @ApiProperty({ type: String, nullable: true })
  parentAlias: string | null;

  @ApiProperty({ type: String, nullable: true })
  avatarUrl: string | null;

  @ApiProperty({ type: Boolean })
  canEdit: boolean;

  @ApiProperty({ type: Boolean })
  canInvite: boolean;

  @ApiProperty({ type: Boolean })
  canDelete: boolean;
}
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

  @ApiPropertyOptional({
    type: Boolean,
    example: false,
    description: 'Allow selecting chore proof photos from the device library',
  })
  allowProofPhotoUpload?: boolean;

  @ApiPropertyOptional({ type: Boolean })
  isOwner?: boolean;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Child birthday available to parents in the family',
  })
  birthday?: string | null;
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
