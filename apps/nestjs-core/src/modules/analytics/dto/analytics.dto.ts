import { createZodDto } from 'nestjs-zod';
import { AnalyticsQuerySchema } from '@findkids/ts-types';

export class AnalyticsQueryDto extends createZodDto(AnalyticsQuerySchema) {}
