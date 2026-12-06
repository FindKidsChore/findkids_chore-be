import { PushPreferencesSchema } from '@findkids/ts-types';
import { createZodDto } from 'nestjs-zod';

export class PushPreferencesDto extends createZodDto(PushPreferencesSchema) {}
