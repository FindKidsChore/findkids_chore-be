import { Global, Module } from '@nestjs/common';
import { AiModule } from '../modules/ai/ai.module';
import { EventsModule } from '../modules/events/events.module';
import { PrismaModule } from './prisma/prisma.module';

@Global()
@Module({
  imports: [AiModule, EventsModule, PrismaModule],
  exports: [AiModule, EventsModule, PrismaModule],
})
export class SharedModule {}
