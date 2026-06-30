import { createZodDto } from 'nestjs-zod';
import { CheckInSchema, CheckLevelSchema } from '@findkids/ts-types';

export class CheckInDto extends createZodDto(CheckInSchema) {}
export class CheckLevelDto extends createZodDto(CheckLevelSchema) {}
