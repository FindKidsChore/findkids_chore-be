import { createZodDto } from 'nestjs-zod';
import {
  ManualTransactionSchema,
  TransactionHistoryQuerySchema,
  TransferStarsSchema,
} from '@findkids/ts-types';

export class ManualTransactionDto extends createZodDto(
  ManualTransactionSchema,
) {}
export class TransactionHistoryQueryDto extends createZodDto(
  TransactionHistoryQuerySchema,
) {}
export class TransferStarsDto extends createZodDto(TransferStarsSchema) {}
