import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { join } from 'path';
import { AiService } from './ai.service';

@Module({
  imports: [
    ClientsModule.register([
      {
        name: 'AI_PACKAGE',
        transport: Transport.GRPC,
        options: {
          package: 'ai',
          protoPath: join(process.cwd(), '../../proto/ai.proto'),
          url: 'localhost:50051',
        },
      },
    ]),
  ],
  providers: [AiService],
  exports: [AiService],
})
export class AiModule {}
