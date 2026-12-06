import { z } from "zod";

export enum Timeframe {
  WEEK = "WEEK",
  MONTH = "MONTH",
}

export const AnalyticsQuerySchema = z.object({
  timeframe: z.nativeEnum(Timeframe).optional().default(Timeframe.WEEK),
});

export type AnalyticsQueryType = z.infer<typeof AnalyticsQuerySchema>;

const CalendarDate = z.string().date();
export const ChildStatisticsQuerySchema = z
  .object({ from: CalendarDate, to: CalendarDate })
  .refine(({ from, to }) => {
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    return days >= 0 && days < 366;
  }, "Date range must contain 1 to 366 days");

export type ChildStatisticsQuery = z.infer<typeof ChildStatisticsQuerySchema>;

const TaskCounts = z.object({
  total: z.number().int(),
  completed: z.number().int(),
});

export const ChildStatisticsSchema = z.object({
  today: CalendarDate,
  timeZone: z.string(),
  from: CalendarDate,
  to: CalendarDate.nullable(),
  firstRecordedDay: CalendarDate.nullable(),
  summary: TaskCounts.extend({
    missed: z.number().int(),
    waitingApproval: z.number().int(),
    today: TaskCounts.nullable(),
  }),
  weekdays: z.array(TaskCounts.extend({ weekday: z.number().int() })),
  tasks: z.array(
    TaskCounts.extend({
      id: z.string(),
      title: z.string(),
      imageUrl: z.string().nullable(),
    }),
  ),
  stars: z.object({
    earned: z.number().int(),
    spent: z.number().int(),
    other: z.array(
      z.object({
        type: z.enum(["PENALTY", "TRANSFER"]),
        amount: z.number().int(),
      }),
    ),
    rewards: z.array(
      z.object({
        id: z.string().nullable(),
        name: z.string().nullable(),
        amount: z.number().int(),
      }),
    ),
  }),
});

export type ChildStatistics = z.infer<typeof ChildStatisticsSchema>;
