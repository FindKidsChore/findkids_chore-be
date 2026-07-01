import { createZodDto } from 'nestjs-zod';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CheckInSchema, CheckLevelSchema } from '@findkids/ts-types';

export class CheckInDto extends createZodDto(CheckInSchema) {}
export class CheckLevelDto extends createZodDto(CheckLevelSchema) {}

export class CheckInResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({ example: 5 })
  awardedStars: number;

  @ApiProperty({ example: 3 })
  currentStreak: number;

  @ApiProperty({ example: 2 })
  retroTicketsRemaining: number;
}

export class CheckLevelResponseDto {
  @ApiProperty({ example: true })
  leveledUp: boolean;

  @ApiPropertyOptional({ example: 2 })
  newLevel?: number;

  @ApiPropertyOptional({ example: 'Tập sự việc nhà' })
  newTitle?: string;
}

export class TitleRoadmapDto {
  @ApiProperty({ example: 1 })
  level: number;

  @ApiProperty({ example: 'Người mới bắt đầu' })
  title: string;

  @ApiProperty({ example: 0 })
  requiredStars: number;

  @ApiProperty({ example: 0 })
  requiredActiveDays: number;

  @ApiProperty({ example: 'Khung Avatar Mầm Non' })
  perksDescription: string;
}
