// Export the profile settings contract without starting databases or queues.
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
const { AuthController } = require('../dist/src/modules/auth/auth.controller');
const { AuthService } = require('../dist/src/modules/auth/auth.service');

class ContractModule {}
Module({
  controllers: [FamilyController, AuthController],
  providers: [
    { provide: FamilyService, useValue: {} },
    { provide: AuthService, useValue: {} },
  ],
})(ContractModule);

(async () => {
  const app = await NestFactory.create(ContractModule, { logger: false });
  try {
    const document = cleanupOpenApiDoc(
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder()
          .setTitle('FindKids Chore API')
          .setVersion('1.0')
          .addBearerAuth()
          .build(),
      ),
    );
    document.paths = {
      '/api/v1/family': { get: document.paths['/api/v1/family'].get },
      '/api/v1/family/members/{childId}': {
        put: document.paths['/api/v1/family/members/{childId}'].put,
      },
      '/api/v1/auth/me': { get: document.paths['/api/v1/auth/me'].get },
    };
    const schemas = document.components.schemas;
    document.components.schemas = Object.fromEntries(
      [
        'UpdateKidProfileDto',
        'FamilyMemberDto',
        'AuthUserDto',
        'FamilyDetailsResponseDto',
        'SuccessResponseDto',
      ].map((name) => [name, schemas[name]]),
    );
    const destination = path.resolve(
      __dirname,
      '../../../docs/api-specs/profile-settings.openapi.json',
    );
    fs.writeFileSync(destination, JSON.stringify(document, null, 2) + '\n');
    console.log('Exported profile settings Swagger contract');
  } finally {
    await app.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
