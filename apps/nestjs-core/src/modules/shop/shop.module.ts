import { Module } from '@nestjs/common';
import { ShopController } from './shop.controller';
import { RewardTemplateController } from './reward-template.controller';
import { ShopService } from './shop.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { EventsModule } from '../events/events.module';

@Module({
  imports: [NotificationsModule, EventsModule],
  controllers: [ShopController, RewardTemplateController],
  providers: [ShopService],
  exports: [ShopService],
})
export class ShopModule {}
