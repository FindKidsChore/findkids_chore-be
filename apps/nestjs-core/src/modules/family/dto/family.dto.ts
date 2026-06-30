import { createZodDto } from 'nestjs-zod';
import { UpdateKidProfileSchema, UpdateFamilySchema } from '@findkids/ts-types';

export class UpdateKidProfileDto extends createZodDto(UpdateKidProfileSchema) {}
export class UpdateFamilyDto extends createZodDto(UpdateFamilySchema) {}
