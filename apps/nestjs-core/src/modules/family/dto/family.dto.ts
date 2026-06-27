import { createZodDto } from 'nestjs-zod';
import { UpdateKidProfileSchema } from '@findkids/ts-types';

export class UpdateKidProfileDto extends createZodDto(UpdateKidProfileSchema) {}
