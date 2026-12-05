require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const { cleanupOpenApiDoc } = require('nestjs-zod');
const {
  FamilyController,
} = require('../dist/src/modules/family/family.controller');
const { FamilyService } = require('../dist/src/modules/family/family.service');

class ContractModule {}
Module({
  controllers: [FamilyController],
  providers: [{ provide: FamilyService, useValue: {} }],
})(ContractModule);

async function exportContract() {
  const app = await NestFactory.create(ContractModule, { logger: false });
  try {
    const config = new DocumentBuilder()
      .setTitle('FindKids Chore Parent Profiles API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = cleanupOpenApiDoc(
      SwaggerModule.createDocument(app, config),
    );
    if (process.argv.includes('--family')) {
      document.info.title = 'FindKids Chore API';
      document.info.description = 'The FindKids Chore API documentation';
      process.stdout.write(JSON.stringify(document));
      return;
    }
    document.paths = Object.fromEntries(
      Object.entries(document.paths).filter(([route]) =>
        route.startsWith('/api/v1/family/parents'),
      ),
    );
    const schemas = document.components.schemas;
    document.components.schemas = Object.fromEntries(
      [
        'FamilyParentProfileDto',
        'FamilyParentProfileResponseDto',
        'SuccessResponseDto',
      ].map((name) => [name, schemas[name]]),
    );
    fs.writeFileSync(
      path.resolve(
        __dirname,
        '../../../docs/api-specs/parent-profiles.openapi.json',
      ),
      JSON.stringify(document, null, 2) + '\n',
    );
  } finally {
    await app.close();
  }
}

exportContract().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
