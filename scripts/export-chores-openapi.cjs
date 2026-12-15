// Generate the chores contract without connecting to databases or external services.
const path = require("node:path");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..");
require("ts-node").register({
  project: path.join(root, "apps/nestjs-core/tsconfig.json"),
  transpileOnly: true,
});
require("reflect-metadata");
const { Test } = require("@nestjs/testing");
const { SwaggerModule, DocumentBuilder } = require("@nestjs/swagger");
const { cleanupOpenApiDoc } = require("nestjs-zod");
const {
  ChoreController,
} = require("../apps/nestjs-core/src/modules/chore/chore.controller");
const {
  ChoreService,
} = require("../apps/nestjs-core/src/modules/chore/chore.service");
const {
  JwtAuthGuard,
} = require("../apps/nestjs-core/src/modules/auth/strategies/jwt-auth.guard");
(async () => {
  const module = await Test.createTestingModule({
    controllers: [ChoreController],
    providers: [{ provide: ChoreService, useValue: {} }],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({ canActivate: () => true })
    .compile();
  const app = module.createNestApplication();
  try {
    await app.init();
    const previous = JSON.parse(
      fs.readFileSync(
        path.join(root, "docs/api-specs/chores.openapi.json"),
        "utf8",
      ),
    );
    const spec = cleanupOpenApiDoc(
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      ),
    );
    spec.info = previous.info;
    spec.servers = previous.servers;
    fs.writeFileSync(
      path.join(root, "docs/api-specs/chores.openapi.json"),
      JSON.stringify(spec, null, 2) + "\n",
    );
    console.log("Generated chores OpenAPI from controller and DTO schemas.");
  } finally {
    await app.close();
  }
})().catch(() => {
  console.error("Chores OpenAPI generation failed.");
  process.exitCode = 1;
});
