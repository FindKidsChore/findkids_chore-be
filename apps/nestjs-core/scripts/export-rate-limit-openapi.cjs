// Generate the current REST contract without opening database/queue connections.
require('reflect-metadata');
const fs = require('node:fs');
const path = require('node:path');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const { cleanupOpenApiDoc } = require('nestjs-zod');

const root = path.resolve(__dirname, '../dist/src/modules');
const controllers = [];
function visit(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) visit(filename);
    else if (entry.name.endsWith('.controller.js') && entry.name !== 'analytics.controller.js') {
      controllers.push(...Object.values(require(filename)).filter((value) => typeof value === 'function'));
    }
  }
}
visit(root);
const dependencies = new Set(controllers.flatMap((controller) => Reflect.getMetadata('design:paramtypes', controller) || []));
class ContractModule {}
Module({ controllers, providers: [...dependencies].map((provide) => ({ provide, useValue: {} })) })(ContractModule);

(async () => {
  const app = await NestFactory.create(ContractModule, { logger: false, abortOnError: false });
  try {
    const document = cleanupOpenApiDoc(SwaggerModule.createDocument(app,
      new DocumentBuilder().setTitle('FindKids Chore API').setDescription('The FindKids Chore API documentation').setVersion('1.0').addBearerAuth().build()));
    const destination = path.resolve(__dirname, '../../../outputs/rate-limit.openapi.json');
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, JSON.stringify(document, null, 2) + '\n');
    const protectedOperations = Object.values(document.paths).flatMap((verbs) => Object.values(verbs)).filter((operation) => operation.responses?.['429']);
    if (protectedOperations.length !== 17) throw new Error(`Expected 17 protected operations, got ${protectedOperations.length}`);
    console.log(`Exported Swagger: ${protectedOperations.length} rate-limited operations`);
  } finally {
    await app.close();
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
