require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const { cleanupOpenApiDoc } = require('nestjs-zod');
const {
  ChildStatisticsController,
} = require('../dist/src/modules/analytics/child-statistics.controller');
const {
  ChildStatisticsService,
} = require('../dist/src/modules/analytics/child-statistics.service');

class ContractModule {}
Module({
  controllers: [ChildStatisticsController],
  providers: [{ provide: ChildStatisticsService, useValue: {} }],
})(ContractModule);

async function exportContract() {
  const app = await NestFactory.create(ContractModule, { logger: false });
  try {
    const document = cleanupOpenApiDoc(
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder()
          .setTitle('FindKids Chore Child Statistics API')
          .setVersion('1.0')
          .addBearerAuth()
          .build(),
      ),
    );
    const endpoint = '/analytics/children/{kidId}/summary';
    const operation = document.paths[endpoint];
    if (!operation?.get)
      throw new Error(`Missing statistics operation at ${endpoint}`);
    document.paths = { [endpoint]: operation };
    document.components.schemas = {
      ChildStatisticsDto: document.components.schemas.ChildStatisticsDto,
    };
    const target = path.resolve(
      __dirname,
      '../../../docs/api-specs/child-statistics.openapi.json',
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
