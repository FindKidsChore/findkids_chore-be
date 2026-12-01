import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { AI_PROTO_PATH, AI_PACKAGE_NAME } from '@findkids/grpc-protos';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AiService } from './ai.service';
import { IntentProcessor } from './intent.processor';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: 'AI_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.GRPC,
          options: {
            package: AI_PACKAGE_NAME,
            protoPath: AI_PROTO_PATH,
            url: config.get<string>('AI_GRPC_URL', 'localhost:50051'),
          },
        }),
      },
    ]),
  ],
  providers: [AiService, IntentProcessor],
  exports: [AiService],
})
export class AiModule {}
