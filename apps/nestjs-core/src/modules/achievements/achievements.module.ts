import { Module } from '@nestjs/common';
import { AchievementsController } from './achievements.controller';
import { AchievementsService } from './achievements.service';
import { AchievementNoticesService } from './achievement-notices.service';
import { EventsModule } from '../events/events.module';
import { NotificationsModule } from '../notifications/notifications.module';
@Module({
  imports: [EventsModule, NotificationsModule],
  controllers: [AchievementsController],
  providers: [AchievementsService, AchievementNoticesService],
})
export class AchievementsModule {}
