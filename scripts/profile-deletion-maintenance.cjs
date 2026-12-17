// Dry run by default. Only local, non-production apply is supported.
const path = require("node:path");
const fs = require("node:fs");
require("dotenv").config({ quiet: true });
const { PrismaClient, Prisma } = require("@prisma/client");
const tables = [
  {
    name: "AchievementContribution",
    orphan: 'NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = t."userId")',
  },
  {
    name: "AchievementNotice",
    orphan:
      'NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = t."userId") OR NOT EXISTS (SELECT 1 FROM "Family" f WHERE f.id = t."familyId")',
  },
  {
    name: "ChoreOverdueNotice",
    orphan:
      'NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = t."userId") OR NOT EXISTS (SELECT 1 FROM "Family" f WHERE f.id = t."familyId")',
  },
];
async function maintain(prisma, { apply = false, backupFile, retryId } = {}) {
  if (apply && !backupFile && !retryId) throw new Error("BACKUP_REQUIRED");
  if (retryId) {
    if (!/^[0-9a-f-]{36}$/i.test(retryId)) throw new Error("INVALID_JOB_ID");
    if (!apply)
      return {
        retryable: await prisma.profileDeletion.count({
          where: { id: retryId, status: "FAILED" },
        }),
      };
    const result = await prisma.profileDeletion.updateMany({
      where: { id: retryId, status: "FAILED" },
      data: {
        status: "RETRY",
        attempts: 0,
        nextAttemptAt: new Date(),
        leaseUntil: null,
        lastError: null,
      },
    });
    return { retried: result.count };
  }
  let backup;
  if (apply) {
    const folder = path.resolve(__dirname, "../outputs/profile-deletion");
    const file = path.resolve(backupFile);
    if (!file.startsWith(folder + path.sep))
      throw new Error("BACKUP_MUST_BE_IN_IGNORED_OUTPUTS");
    fs.mkdirSync(folder, { recursive: true });
    backup = fs.openSync(file, "wx", 0o600);
  }
  const stats = {};
  try {
    for (const table of tables) {
      // Identifiers/predicates come exclusively from the fixed table list above.
      const [{ count }] = await prisma.$queryRawUnsafe(
        `SELECT COUNT(*)::int AS count FROM "${table.name}" t WHERE (${table.orphan})`,
      );
      stats[table.name] = { orphaned: count, removed: 0 };
      if (!apply) continue;
      let cursor = "";
      for (;;) {
        const batch = await prisma.$transaction(async (tx) => {
          const rows = await tx.$queryRawUnsafe(
            `SELECT t.* FROM "${table.name}" t WHERE (${table.orphan}) AND t.id > $1 ORDER BY t.id LIMIT 200 FOR UPDATE`,
            cursor,
          );
          if (!rows.length) return [];
          // Backup must be durable before the delete commits. A rollback can leave
          // extra backup lines; it cannot leave deleted rows without a backup.
          for (const row of rows)
            fs.writeSync(
              backup,
              JSON.stringify({ table: table.name, row }) + "\n",
            );
          fs.fsyncSync(backup);
          await tx.$executeRaw(
            Prisma.sql`DELETE FROM ${Prisma.raw('"' + table.name + '"')} WHERE id IN (${Prisma.join(rows.map((r) => r.id))})`,
          );
          return rows;
        });
        if (!batch.length) break;
        cursor = batch.at(-1).id;
        stats[table.name].removed += batch.length;
      }
    }
    if (apply) {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "AchievementContribution" VALIDATE CONSTRAINT "AchievementContribution_userId_fkey"',
      );
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "AchievementNotice" VALIDATE CONSTRAINT "AchievementNotice_userId_fkey"',
      );
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "AchievementNotice" VALIDATE CONSTRAINT "AchievementNotice_familyId_fkey"',
      );
    }
    return {
      apply,
      tables: stats,
      cleanup: await prisma.profileDeletion.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
    };
  } finally {
    if (backup !== undefined) fs.closeSync(backup);
  }
}
module.exports = { maintain };
if (require.main === module) {
  const apply = process.argv.includes("--apply");
  const retryId = process.argv.find((a) => a.startsWith("--retry="))?.slice(8);
  const url = new URL(process.env.DATABASE_URL);
  if (
    apply &&
    (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      process.env.NODE_ENV === "production")
  ) {
    console.error("Apply is restricted to local non-production databases.");
    process.exitCode = 1;
  } else {
    const prisma = new PrismaClient({ log: [] });
    const backupFile = path.resolve(
      __dirname,
      `../outputs/profile-deletion/orphans-${Date.now()}.jsonl`,
    );
    maintain(prisma, { apply, backupFile, retryId })
      .then((stats) => console.log(JSON.stringify(stats)))
      .catch(() => {
        console.error(
          "Maintenance failed; preserve the backup and rerun dry-run.",
        );
        process.exitCode = 1;
      })
      .finally(() => prisma.$disconnect());
  }
}
