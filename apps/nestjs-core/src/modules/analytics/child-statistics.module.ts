import { Module } from '@nestjs/common';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { ChildStatisticsController } from './child-statistics.controller';
import { ChildStatisticsService } from './child-statistics.service';

@Module({
  imports: [PrismaModule],
  controllers: [ChildStatisticsController],
  providers: [ChildStatisticsService],
})
export class ChildStatisticsModule {}
