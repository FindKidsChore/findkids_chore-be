import { createZodDto } from 'nestjs-zod';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CreateChoreSchema,
  UpdateChoreSchema,
  SubmitChoreSchema,
  ReviewChoreSchema,
} from '@findkids/ts-types';

export class CreateChoreDto extends createZodDto(CreateChoreSchema) {}
export class UpdateChoreDto extends createZodDto(UpdateChoreSchema) {}
export class SubmitChoreDto extends createZodDto(SubmitChoreSchema) {}
export class ReviewChoreDto extends createZodDto(ReviewChoreSchema) {}

export class ChoreDto {
  @ApiProperty({ example: 'uuid' })
  id: string;
  @ApiProperty({ example: 'Lau nhà' })
  title: string;
  @ApiPropertyOptional({ example: 'Lau sạch các phòng' })
  description?: string;
  @ApiPropertyOptional({ example: 'https://example.com/icon.png' })
  imageUrl?: string;
  @ApiProperty({ example: 10 })
  reminderOffset: number;
  @ApiProperty({ example: 10 })
  starsReward: number;
  @ApiProperty({ example: 'PENDING' })
  status: string;
  @ApiPropertyOptional({
    example: { id: 'uuid', name: 'Bé Na', avatarUrl: 'url' },
  })
  kid?: {
    id: string;
    name: string;
    avatarUrl?: string;
  };
}

export class ChoreTemplateDto {
  @ApiProperty({ example: 'uuid' })
  id: string;
  @ApiProperty({ example: 'Lau nhà' })
  title: string;
  @ApiProperty({ example: 10 })
  suggestedStars: number;
}
