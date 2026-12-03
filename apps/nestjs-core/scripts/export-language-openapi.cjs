require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const { cleanupOpenApiDoc } = require('nestjs-zod');
const { AuthController } = require('../dist/src/modules/auth/auth.controller');
const { AuthService } = require('../dist/src/modules/auth/auth.service');

class ContractModule {}
Module({
  controllers: [AuthController],
  providers: [{ provide: AuthService, useValue: {} }],
})(ContractModule);

async function exportLanguageContract() {
  const app = await NestFactory.create(ContractModule, { logger: false });
  try {
    const document = cleanupOpenApiDoc(SwaggerModule.createDocument(app,
      new DocumentBuilder().setTitle('FindKids Chore Language API').setVersion('1.0').addBearerAuth().build()));
    const selected = ['/api/v1/auth/me', '/api/v1/auth/me/language'];
    document.paths = Object.fromEntries(selected.map((endpoint) => [endpoint, document.paths[endpoint]]));
    delete document.paths['/api/v1/auth/me'].patch;
    const schemas = document.components.schemas;
    document.components.schemas = Object.fromEntries(
      ['AuthUserDto', 'UpdateLanguageDto', 'LanguageDto'].map((name) => [name, schemas[name]]),
    );
    const target = path.resolve(__dirname, '../../../docs/api-specs/language.openapi.json');
    fs.writeFileSync(target, JSON.stringify(document, null, 2) + '\n');
  } finally {
    await app.close();
  }
}

exportLanguageContract().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
