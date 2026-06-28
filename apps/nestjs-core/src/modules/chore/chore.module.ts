import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { join } from 'path';
import { ChoreService } from './chore.service';
import { ChoreController } from './chore.controller';
import { EventsModule } from '../events/events.module';

@Module({
  imports: [
    EventsModule,
    ClientsModule.register([
      {
        name: 'AI_PACKAGE',
        transport: Transport.GRPC,
        options: {
          package: 'ai',
          protoPath: join(
            process.cwd(),
            '../../packages/grpc-protos/src/ai.proto',
          ),
          url: 'localhost:50051',
        },
      },
    ]),
  ],
  providers: [ChoreService],
  controllers: [ChoreController],
})
export class ChoreModule {}
