const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { PrismaClient } = require("@prisma/client");
const {
  migrateRelease,
} = require("../../apps/nestjs-core/scripts/migrate-release.cjs");
const execute = promisify(execFile);
const databaseUrl = process.env.RELEASE_MIGRATION_TEST_DATABASE_URL;

test(
  "release initialization, pending migration and retry on isolated PostgreSQL schema",
  { skip: !databaseUrl, timeout: 180000 },
  async () => {
    const parsed = new URL(databaseUrl);
    const schemaName = "release_migration_fixture";
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname) ||
      parsed.searchParams.get("schema") !== schemaName
    ) {
      throw new Error(
        "Use the isolated local release_migration_fixture schema.",
      );
    }
    const root = path.resolve(__dirname, "../..");
    const core = path.join(root, "apps/nestjs-core");
    const schema = path.join(core, "prisma/schema.prisma");
    const directory = path.join(core, "prisma/migrations");
    const migrations = fs
      .readdirSync(directory, { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() &&
          fs.existsSync(path.join(directory, entry.name, "migration.sql")),
      )
      .map((entry) => entry.name)
      .sort();
    const adminUrl = new URL(databaseUrl);
    adminUrl.searchParams.set("schema", "public");
    const admin = new PrismaClient({
      datasourceUrl: adminUrl.toString(),
      log: [],
    });
    const prisma = new PrismaClient({ datasourceUrl: databaseUrl, log: [] });
    let owned = false;
    const calls = [];
    let proofColumnBeforeDeploy;
    async function runPrisma(args) {
      calls.push(args);
      if (args[0] === "migrate" && args[1] === "deploy") {
        const [row] = await prisma.$queryRaw`
          SELECT EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = current_schema() AND table_name = 'User'
            AND column_name = 'allowProofPhotoUpload') AS present`;
        proofColumnBeforeDeploy = row.present;
      }
      try {
        await execute(
          process.execPath,
          [
            require.resolve("prisma/build/index.js"),
            ...args,
            ...(args[1] === "diff" ? [] : ["--schema", schema]),
          ],
          {
            cwd: core,
            env: { ...process.env, DATABASE_URL: databaseUrl },
            windowsHide: true,
          },
        );
      } catch (error) {
        throw new Error(
          `Fixture Prisma command ${args.slice(0, 2).join(" ")} failed (${error.code}).`,
        );
      }
    }
    try {
      const existing = await admin.$queryRaw`
        SELECT schema_name FROM information_schema.schemata WHERE schema_name = ${schemaName}`;
      assert.equal(existing.length, 0, "Fixture schema must not already exist");
      await admin.$executeRawUnsafe(
        'CREATE SCHEMA "release_migration_fixture"',
      );
      owned = true;
      await assert.rejects(
        migrateRelease({
          prisma,
          runPrisma,
          migrations,
          initialize: false,
          log() {},
        }),
        /initialize_database=true/,
      );
      assert.equal(calls.length, 0);
      await migrateRelease({
        prisma,
        runPrisma,
        migrations,
        initialize: true,
        log() {},
      });
      assert.equal(
        proofColumnBeforeDeploy,
        false,
        "New photo column must be applied by pending SQL, not baseline",
      );
      const history = await prisma.$queryRaw`
        SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
      assert.deepEqual(
        history.map((row) => row.migration_name).sort(),
        migrations,
      );
      const kid = await prisma.user.create({
        data: { name: "Release fixture child", role: "KID" },
      });
      assert.equal(kid.allowProofPhotoUpload, false);
      await assert.rejects(
        prisma.user.update({ where: { id: kid.id }, data: { language: "xx" } }),
      );
      const [objects] = await prisma.$queryRaw`
        SELECT EXISTS (SELECT 1 FROM pg_constraint
          WHERE connamespace = current_schema()::regnamespace AND conname = 'User_language_check') AS language_check,
          EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'assigned_chore_archive_overdue'
            AND tgrelid = '"AssignedChore"'::regclass AND NOT tgisinternal) AS archive_trigger`;
      assert.deepEqual(objects, {
        language_check: true,
        archive_trigger: true,
      });
      // Retry through the actual executable copied into the release image.
      await execute(
        process.execPath,
        [path.join(core, "scripts/migrate-release.cjs"), "false"],
        {
          cwd: core,
          env: { ...process.env, DATABASE_URL: databaseUrl },
          windowsHide: true,
        },
      );
      assert.equal(
        (await prisma.user.findUniqueOrThrow({ where: { id: kid.id } }))
          .allowProofPhotoUpload,
        false,
      );
      await runPrisma([
        "migrate",
        "diff",
        "--from-schema-datasource",
        schema,
        "--to-schema-datamodel",
        schema,
        "--exit-code",
      ]);
    } finally {
      await prisma.$disconnect();
      if (owned)
        await admin.$executeRawUnsafe(
          'DROP SCHEMA "release_migration_fixture" CASCADE',
        );
      await admin.$disconnect();
    }
  },
);
