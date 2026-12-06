require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const { cleanupOpenApiDoc } = require('nestjs-zod');
const {
  NotificationsController,
} = require('../dist/src/modules/notifications/notifications.controller');
const { PrismaService } = require('../dist/src/shared/prisma/prisma.service');

class ContractModule {}
Module({
  controllers: [NotificationsController],
  providers: [{ provide: PrismaService, useValue: {} }],
})(ContractModule);

async function exportContract() {
  const app = await NestFactory.create(ContractModule, { logger: false });
  try {
    const config = new DocumentBuilder()
      .setTitle('FindKids Chore Push Preferences API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = cleanupOpenApiDoc(
      SwaggerModule.createDocument(app, config),
    );
    const route = '/notifications/preferences';
    document.paths = { [route]: document.paths[route] };
    const target = path.resolve(
      __dirname,
      '../../../docs/api-specs/push-preferences.openapi.json',
    );
    fs.writeFileSync(target, JSON.stringify(document, null, 2) + '\n');
  } finally {
    await app.close();
  }
}

exportContract().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
