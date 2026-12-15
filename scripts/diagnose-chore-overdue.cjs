// Read-only local diagnostics. Never prints credentials, device tokens or identities.
const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const { PrismaClient } = require('@prisma/client');
const root = path.resolve(__dirname, '..');
const env = { ...process.env };
for (const file of ['apps/nestjs-worker/.env', '.env']) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) continue;
  for (const [key, value] of Object.entries(dotenv.parse(fs.readFileSync(full)))) {
    if (env[key] === undefined) env[key] = value;
  }
}
const url = new URL(env.DATABASE_URL);
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || env.NODE_ENV === 'production') {
  throw new Error('Only a local non-production database is permitted.');
}
const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } }, log: [] });
(async () => {
  const now = new Date();
  const vietnamDay = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
  const day = process.argv[2] ?? vietnamDay;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Use YYYY-MM-DD.');
  const from = new Date(`${day}T00:00:00+07:00`);
  const until = new Date(from.getTime() + 86400000);
  const alarmTime = process.argv[3] ?? '18:56';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(alarmTime)) throw new Error('Use HH:mm.');
  const rows = await db.assignedChore.findMany({
    where: { alarmTime, dueDate: { gte: from, lt: until } },
    select: {
      status: true, timeOfDay: true, dueDate: true, penaltyEnabled: true,
      reminderCount: true, nextReminderAt: true, lastReminderAt: true,
      penaltyEligibleAt: true, notificationBlockedAt: true, penalizedAt: true,
      penaltyPlanned: true, penaltyActual: true,
      kid: { select: { deviceTokens: true, pushNotificationsEnabled: true } },
    },
  });
  console.log(JSON.stringify({
    now, enabled: env.CHORE_OVERDUE_ENABLED === 'true',
    firebaseConfigured: !!(env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY_B64),
    matchingTasks: rows.map(({ kid, ...row }) => ({ ...row,
      childDeviceCount: kid.deviceTokens.length,
      childPushEnabled: kid.pushNotificationsEnabled,
    })),
  }, null, 2));
})().catch(error => {
  console.error(error.code ? `Diagnostic failed (${error.code}).` : 'Diagnostic failed; check local configuration and database availability.');
  process.exitCode = 1;
}).finally(() => db.$disconnect());
