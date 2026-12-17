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
const {
  AchievementsController,
} = require("../apps/nestjs-core/src/modules/achievements/achievements.controller");
const {
  AchievementsService,
} = require("../apps/nestjs-core/src/modules/achievements/achievements.service");
const {
  JwtAuthGuard,
} = require("../apps/nestjs-core/src/modules/auth/strategies/jwt-auth.guard");
(async () => {
  const module = await Test.createTestingModule({
    controllers: [AchievementsController],
    providers: [{ provide: AchievementsService, useValue: {} }],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({ canActivate: () => true })
    .compile();
  const app = module.createNestApplication();
  try {
    await app.init();
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle("Achievements")
        .setVersion("1")
        .addBearerAuth()
        .build(),
    );
    fs.writeFileSync(
      path.join(root, "docs/api-specs/achievements.openapi.json"),
      JSON.stringify(doc, null, 2) + "\n",
    );
    console.log("Exported achievements contract");
  } finally {
    await app.close();
  }
})().catch(() => {
  console.error("Achievements contract export failed");
  process.exitCode = 1;
});
