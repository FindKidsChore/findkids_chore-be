import {
  CallActionParamsSchema,
  CallRejectResponseSchema,
} from '@findkids/ts-types';
import { createZodDto } from 'nestjs-zod';

export class CallActionParamsDto extends createZodDto(CallActionParamsSchema) {}
export class CallRejectResponseDto extends createZodDto(
  CallRejectResponseSchema,
) {}
