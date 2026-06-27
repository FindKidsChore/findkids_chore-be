import { createZodDto } from 'nestjs-zod';
import {
  CreateChoreSchema,
  SubmitChoreSchema,
  ReviewChoreSchema,
} from '@findkids/ts-types';

export class CreateChoreDto extends createZodDto(CreateChoreSchema) {}
export class SubmitChoreDto extends createZodDto(SubmitChoreSchema) {}
export class ReviewChoreDto extends createZodDto(ReviewChoreSchema) {}
