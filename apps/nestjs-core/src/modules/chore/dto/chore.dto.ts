import { createZodDto } from 'nestjs-zod';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CreateChoreSchema,
  SubmitChoreSchema,
  ReviewChoreSchema,
} from '@findkids/ts-types';

export class CreateChoreDto extends createZodDto(CreateChoreSchema) {}
export class SubmitChoreDto extends createZodDto(SubmitChoreSchema) {}
export class ReviewChoreDto extends createZodDto(ReviewChoreSchema) {}

export class ChoreDto {
  @ApiProperty({ example: 'uuid' })
  id: string;
  @ApiProperty({ example: 'Lau nhà' })
  title: string;
  @ApiPropertyOptional({ example: 'Lau sạch các phòng' })
  description?: string;
  @ApiProperty({ example: 10 })
  rewardStars: number;
  @ApiProperty({ example: 'PENDING' })
  status: string;
}

export class ChoreTemplateDto {
  @ApiProperty({ example: 'uuid' })
  id: string;
  @ApiProperty({ example: 'Lau nhà' })
  title: string;
  @ApiProperty({ example: 10 })
  suggestedStars: number;
}
