require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { ConfigService } = require('@nestjs/config');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const { cleanupOpenApiDoc } = require('nestjs-zod');
const { CallController } = require('../dist/src/modules/call/call.controller');
const { CallService } = require('../dist/src/modules/call/call.service');
const { ChatService } = require('../dist/src/modules/chat/chat.service');
const { EventsGateway } = require('../dist/src/modules/events/events.gateway');
const { PrismaService } = require('../dist/src/shared/prisma/prisma.service');
const { RedisService } = require('../dist/src/shared/redis/redis.service');

class ContractModule {}
Module({
  controllers: [CallController],
  providers: [
    CallService,
    ChatService,
    ConfigService,
    EventsGateway,
    PrismaService,
    RedisService,
  ].map((provide) => ({ provide, useValue: {} })),
})(ContractModule);

(async () => {
  const app = await NestFactory.create(ContractModule, { logger: false });
  try {
    const config = new DocumentBuilder()
      .setTitle('FindKids Chore Call Actions API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = cleanupOpenApiDoc(
      SwaggerModule.createDocument(app, config),
    );
    const route = '/chat/call/{callId}/reject';
    if (!document.paths[route]?.post)
      throw new Error('Missing reject call contract');
    document.paths = { [route]: document.paths[route] };
    fs.writeFileSync(
      path.resolve(
        __dirname,
        '../../../docs/api-specs/call-actions.openapi.json',
      ),
      JSON.stringify(document, null, 2) + '\n',
    );
  } finally {
    await app.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
