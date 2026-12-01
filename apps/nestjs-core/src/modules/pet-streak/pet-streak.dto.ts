import { RenamePetSchema } from '@findkids/ts-types';
import { ApiProperty } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import type { PetState } from './pet-streak.rules';

export class RenamePetDto extends createZodDto(RenamePetSchema) {}

export class PetNameDto {
  @ApiProperty({ type: String, maxLength: 24 })
  name: string;
}

export class PetStreakStatusDto {
  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: 24,
    description:
      'Null before the first rename. Empty means use the default name.',
  })
  name: string | null;

  @ApiProperty({ enum: ['LOCKED', 'ACTIVE', 'FROZEN', 'LOST'] })
  state: PetState;

  @ApiProperty()
  currentStreak: number;

  @ApiProperty()
  bestStreak: number;

  @ApiProperty({ enum: [0, 1, 2, 3] })
  phase: number;

  @ApiProperty()
  restoresRemaining: number;

  @ApiProperty({ type: String, format: 'date-time' })
  nextTransitionAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  serverTime: Date;
}
