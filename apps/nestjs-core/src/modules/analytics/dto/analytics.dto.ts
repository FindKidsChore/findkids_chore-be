import { createZodDto } from 'nestjs-zod';
import { ApiProperty } from '@nestjs/swagger';
import {
  AnalyticsQuerySchema,
  ChildStatisticsQuerySchema,
  ChildStatisticsSchema,
} from '@findkids/ts-types';

export class AnalyticsQueryDto extends createZodDto(AnalyticsQuerySchema) {}
export class ChildStatisticsQueryDto extends createZodDto(
  ChildStatisticsQuerySchema,
) {}
export class ChildStatisticsDto extends createZodDto(ChildStatisticsSchema) {}

export class KidProductivityDto {
  @ApiProperty({ example: 'uuid-1234' })
  id: string;
  @ApiProperty({ example: 'John' })
  name: string;
  @ApiProperty({ example: 85 })
  completionRate: number;
  @ApiProperty({ example: 10 })
  completedTasks: number;
  @ApiProperty({ example: 2 })
  missedTasks: number;
  @ApiProperty({ example: 5 })
  trendDeviation: number;
  @ApiProperty({ example: 'UP' })
  trend: string;
}

export class ProductivityResponseDto {
  @ApiProperty({ example: 80 })
  averageCompletionRate: number;

  @ApiProperty({ example: 'UP' })
  trend: string;

  @ApiProperty({ type: [KidProductivityDto] })
  childrenStats: KidProductivityDto[];
}

export class ChartDataDto {
  @ApiProperty({ example: 'Monday' })
  label: string;
  @ApiProperty({ example: 50 })
  earned: number;
  @ApiProperty({ example: 20 })
  spent: number;
}

export class CashflowResponseDto {
  @ApiProperty({ example: 500 })
  totalEarned: number;
  @ApiProperty({ example: 200 })
  totalSpent: number;
  @ApiProperty({ example: 300 })
  netGrowth: number;
  @ApiProperty({ type: [ChartDataDto] })
  chartData: ChartDataDto[];
}

export class InsightDto {
  @ApiProperty({ example: 'uuid' })
  id: string;
  @ApiProperty({ example: 'Khá khen cho bé...' })
  content: string;
  @ApiProperty({ example: 'POSITIVE' })
  type: string;
  @ApiProperty({ example: '2026-07-01' })
  createdAt: Date;
}
