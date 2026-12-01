// Export only the curated reward-template contract without booting external services.
require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const { RewardTemplateController } = require('../dist/src/modules/shop/reward-template.controller');
const { ShopService } = require('../dist/src/modules/shop/shop.service');

class ContractModule {}
Module({ controllers: [RewardTemplateController], providers: [{ provide: ShopService, useValue: {} }] })(ContractModule);

(async () => {
  const app = await NestFactory.create(ContractModule, { logger: false });
  try {
    const document = SwaggerModule.createDocument(app,
      new DocumentBuilder().setTitle('FindKids Reward Templates API').setVersion('1.0').addBearerAuth().build());
    const destination = path.resolve(__dirname, '../../../docs/api-specs/reward-templates.openapi.json');
    fs.writeFileSync(destination, JSON.stringify(document, null, 2) + '\n');
    console.log('Exported reward templates Swagger contract');
  } finally {
    await app.close();
  }
})().catch(() => { console.error('Reward templates Swagger export failed'); process.exitCode = 1; });
