import { z } from 'zod';

export const TransactionTypeEnum = z.enum(['EARN', 'SPEND', 'PENALTY', 'TRANSFER']);

export const ManualTransactionSchema = z.object({
  childId: z.string().uuid('Invalid child ID format'),
  type: z.enum(['EARN', 'PENALTY']),
  amount: z.number().int().positive('Amount must be a positive integer'),
  description: z.string().max(255).optional(),
});

export const TransactionHistoryQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(10),
  type: z.string().optional(),
});

export const TransferStarsSchema = z.object({
  receiverId: z.string().uuid('Invalid receiver ID format'),
  amount: z.number().int().positive('Amount must be a positive integer'),
});

export type ManualTransactionDtoType = z.infer<typeof ManualTransactionSchema>;
export type TransactionHistoryQueryDtoType = z.infer<typeof TransactionHistoryQuerySchema>;
export type TransferStarsDtoType = z.infer<typeof TransferStarsSchema>;
