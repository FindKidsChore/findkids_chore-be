// Export the real controller/DTO contract without booting external databases or queues.
require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const { ChoreController } = require('../dist/src/modules/chore/chore.controller');
const { ChoreService } = require('../dist/src/modules/chore/chore.service');
const { cleanupOpenApiDoc } = require('nestjs-zod');
class ContractModule {}
Module({ controllers: [ChoreController], providers: [{ provide: ChoreService, useValue: {} }] })(ContractModule);
(async () => {
  const app = await NestFactory.create(ContractModule, { logger: false });
  try {
    const document = cleanupOpenApiDoc(SwaggerModule.createDocument(app,
      new DocumentBuilder().setTitle('FindKids Chore API').setVersion('1.0').addBearerAuth().build()));
    const destination = path.resolve(__dirname, '../../../docs/api-specs/chores.openapi.json');
    fs.writeFileSync(destination, JSON.stringify(document, null, 2) + '\n');
    console.log('Exported chore Swagger contract');
  } finally { await app.close(); }
})().catch(() => { console.error('Chore Swagger export failed'); process.exitCode = 1; });
