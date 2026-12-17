// Local-only audit and additive migration runner. Never prints connection credentials.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const dotenv = require('dotenv');
const { PrismaClient } = require('@prisma/client');
const root = path.resolve(__dirname, '..');
const environment = { ...process.env };
for (const file of ['apps/nestjs-core/.env', '.env']) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) continue;
  for (const [key, value] of Object.entries(dotenv.parse(fs.readFileSync(full)))) {
    if (environment[key] === undefined) environment[key] = value;
  }
}
const url = new URL(environment.DATABASE_URL);
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || environment.NODE_ENV === 'production') {
  throw new Error('Only a local non-production database is permitted.');
}
const db = new PrismaClient({ datasources: { db: { url: environment.DATABASE_URL } }, log: [] });
const migration = '20261214090000_chore_overdue_policy';
async function audit() {
  const tables = await db.$queryRaw`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('AssignedChore', 'ChoreOverdueNotice', 'ChoreReminderDelivery', '_prisma_migrations')`;
  const columns = await db.$queryRaw`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'AssignedChore' AND column_name IN ('penaltyEnabled', 'penaltyVersion', 'deadlineTime')`;
  const history = tables.some(t => t.table_name === '_prisma_migrations')
    ? await db.$queryRaw`SELECT migration_name, finished_at IS NOT NULL AS applied, rolled_back_at IS NOT NULL AS rolled_back FROM _prisma_migrations ORDER BY started_at`
    : [];
  const applied = new Set(history.filter(m => m.applied).map(m => m.migration_name));
  const pending = fs.readdirSync(path.join(root, 'apps/nestjs-core/prisma/migrations'), { withFileTypes: true }).filter(d => d.isDirectory() && !applied.has(d.name)).map(d => d.name);
  console.log(JSON.stringify({ host: url.hostname, port: url.port || '5432', tables: tables.map(t => t.table_name), columns: columns.map(c => c.column_name), pending, failed: history.filter(m => !m.applied && !m.rolled_back).map(m => m.migration_name) }, null, 2));
  if (tables.some(t => t.table_name === 'ChoreOverdueNotice') && tables.some(t => t.table_name === 'ChoreReminderDelivery')) {
    // Exercise the same generated Prisma models used by the API/Worker; print no records.
    await db.assignedChore.findMany({ take: 1 });
    await db.choreOverdueNotice.findMany({ take: 1 });
    await db.choreReminderDelivery.findMany({ take: 1 });
    console.log('Prisma chore and overdue queries succeeded (records not printed).');
  }
  return { history, pending };
}
(async () => {
  const { history, pending } = await audit();
  if (!process.argv.includes('--apply')) return;
  if (history.some(m => !m.applied && !m.rolled_back)) throw new Error('Resolve failed local migrations before applying.');
  if (pending.length === 0) { console.log('No pending migration.'); return; }
  if (pending.length !== 1 || pending[0] !== migration) throw new Error('Refusing to run unrelated pending migrations.');
  const result = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy', '--schema', 'apps/nestjs-core/prisma/schema.prisma'], { cwd: root, env: environment, encoding: 'utf8' });
  if (result.status !== 0) throw new Error('Local migrate deploy failed; inspect Prisma migration status. No reset is attempted.');
  console.log('Applied additive chore overdue migration on the local database.');
  await audit();
})().catch(error => {
  console.error(error.code ? `Local database operation failed (${error.code}).` : error.message);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
