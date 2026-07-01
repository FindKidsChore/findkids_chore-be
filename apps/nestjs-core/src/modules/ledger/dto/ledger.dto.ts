import { createZodDto } from 'nestjs-zod';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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

export class TransactionDto {
  @ApiProperty({ example: 'txn-uuid' })
  id: string;

  @ApiProperty({ example: 'family-uuid' })
  familyId: string;

  @ApiProperty({ example: 'kid-uuid' })
  userId: string;

  @ApiProperty({ example: 'EARN' })
  type: string;

  @ApiProperty({ example: 100 })
  amount: number;

  @ApiPropertyOptional({ example: 'Làm tốt lắm' })
  description?: string;

  @ApiProperty({ example: '2026-10-01T00:00:00.000Z' })
  createdAt: Date;
}

export class TransactionHistoryResponseDto {
  @ApiProperty({ type: [TransactionDto] })
  data: TransactionDto[];

  @ApiProperty({ example: 50 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ example: 5 })
  totalPages: number;
}

export class ManualTransactionResponseDto {
  @ApiProperty({ type: TransactionDto })
  transaction: TransactionDto;
}
