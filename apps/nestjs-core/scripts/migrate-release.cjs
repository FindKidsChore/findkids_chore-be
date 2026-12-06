// Run once per release, before replacing Core/Worker containers.
const LEGACY_BASELINE = '20261205120000_user_push_notifications_enabled';
const BASELINE_SQL = 'prisma/release-baseline/20261205120000.sql';

class BaselineRequiredError extends Error {}

async function migrateRelease({
  prisma,
  runPrisma,
  migrations,
  initialize,
  log = console.log,
}) {
  const [state] = await prisma.$queryRaw`
    SELECT count(*)::int AS tables,
      to_regclass(format('%I.%I', current_schema(), '_prisma_migrations')) IS NOT NULL AS history
    FROM pg_catalog.pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'
  `;
  const history = state.history
    ? await prisma.$queryRaw`SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations"`
    : [];

  if (state.tables === 0 && history.length === 0) {
    if (!initialize) {
      throw new BaselineRequiredError(
        'Empty database: rerun the workflow with initialize_database=true.',
      );
    }
    // The legacy SQL chain cannot recreate today's schema from an empty database.
    // The frozen snapshot includes custom checks/triggers missing from db push.
    // Future migrations must run as SQL, rather than being skipped by a moving snapshot.
    log(
      'Initializing empty database and recording the release migration baseline.',
    );
    await runPrisma(['db', 'execute', '--file', BASELINE_SQL]);
    for (const name of migrations.filter((name) => name <= LEGACY_BASELINE)) {
      await runPrisma(['migrate', 'resolve', '--applied', name]);
    }
  } else {
    const applied = new Set(
      history
        .filter((row) => row.finished_at && !row.rolled_back_at)
        .map((row) => row.migration_name),
    );
    const missing = migrations.filter(
      (name) => name <= LEGACY_BASELINE && !applied.has(name),
    );
    if (missing.length) {
      throw new BaselineRequiredError(
        'Existing database has no complete legacy migration baseline. Deployment stopped before replacing applications. ' +
          'Back up and verify its schema against the deployed release, then baseline only the verified migrations; see deploy/README.md. ' +
          'Missing legacy migrations: ' +
          missing.join(', '),
      );
    }
  }
  log('Applying pending release migrations.');
  await runPrisma(['migrate', 'deploy']);
}

module.exports = { migrateRelease, LEGACY_BASELINE, BASELINE_SQL };

if (require.main === module) {
  const fs = require('node:fs');
  const path = require('node:path');
  const { execFileSync } = require('node:child_process');
  const { PrismaClient } = require('@prisma/client');
  const core = path.resolve(__dirname, '..');
  const schema = path.join(core, 'prisma/schema.prisma');
  const directory = path.join(core, 'prisma/migrations');
  const prisma = new PrismaClient({ log: [] });
  const initialize = process.argv[2];
  (async () => {
    try {
      if (!['true', 'false'].includes(initialize)) {
        throw new BaselineRequiredError(
          'Pass true or false for database initialization.',
        );
      }
      const migrations = fs
        .readdirSync(directory, { withFileTypes: true })
        .filter(
          (entry) =>
            entry.isDirectory() &&
            fs.existsSync(path.join(directory, entry.name, 'migration.sql')),
        )
        .map((entry) => entry.name)
        .sort();
      if (!migrations.includes(LEGACY_BASELINE)) {
        throw new BaselineRequiredError(
          'Release image is missing its legacy baseline migration.',
        );
      }
      await migrateRelease({
        prisma,
        migrations,
        initialize: initialize === 'true',
        runPrisma(args) {
          execFileSync(
            process.execPath,
            [
              require.resolve('prisma/build/index.js'),
              ...args,
              '--schema',
              schema,
            ],
            { cwd: core, stdio: 'inherit', windowsHide: true },
          );
        },
      });
    } finally {
      await prisma.$disconnect();
    }
  })().catch((error) => {
    console.error(
      error instanceof BaselineRequiredError
        ? error.message
        : `Release migration failed (${error.code || error.status || 'unknown'}). Applications were not replaced; inspect migration output.`,
    );
    process.exitCode = 1;
  });
}
