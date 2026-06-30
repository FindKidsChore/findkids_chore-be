import { Global, Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { NotificationsModule } from '../modules/notifications/notifications.module';

@Global()
@Module({
  imports: [PrismaModule, NotificationsModule],
  exports: [PrismaModule, NotificationsModule],
})
export class SharedModule {}
