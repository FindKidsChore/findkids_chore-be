import { z } from 'zod';

export enum Timeframe {
  WEEK = 'WEEK',
  MONTH = 'MONTH',
}

export const AnalyticsQuerySchema = z.object({
  timeframe: z.nativeEnum(Timeframe).optional().default(Timeframe.WEEK),
});

export type AnalyticsQueryType = z.infer<typeof AnalyticsQuerySchema>;
