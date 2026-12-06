const test = require("node:test");
const assert = require("node:assert/strict");
const {
  migrateRelease,
  LEGACY_BASELINE,
  BASELINE_SQL,
} = require("../../apps/nestjs-core/scripts/migrate-release.cjs");

const migrations = [
  "20260627182505_auth_schema",
  LEGACY_BASELINE,
  "20261206100000_allow_proof_photo_upload",
];
const completed = (name) => ({
  migration_name: name,
  finished_at: new Date(),
  rolled_back_at: null,
});
function fixture({
  tables = 5,
  history = migrations.slice(0, 2).map(completed),
  initialize = false,
  fail,
} = {}) {
  const calls = [];
  let reads = 0;
  return {
    calls,
    run: () =>
      migrateRelease({
        migrations,
        initialize,
        log() {},
        prisma: {
          async $queryRaw() {
            reads++;
            return reads === 1
              ? [{ tables, history: history !== null }]
              : history;
          },
        },
        async runPrisma(args) {
          calls.push(args);
          if (args.includes(fail))
            throw new Error("simulated database failure");
        },
      }),
  };
}

test("existing baselined database applies pending SQL without db push or resolve", async () => {
  const value = fixture();
  await value.run();
  assert.deepEqual(value.calls, [["migrate", "deploy"]]);
});
test("initialization flag on an existing baselined database still uses migrate deploy only", async () => {
  const value = fixture({ initialize: true });
  await value.run();
  assert.deepEqual(value.calls, [["migrate", "deploy"]]);
});
for (const [index, history] of [
  null,
  [],
  [completed(migrations[0])],
  [{ ...completed(LEGACY_BASELINE), rolled_back_at: new Date() }],
].entries()) {
  test(`existing data with absent/incomplete baseline stops before any SQL command (case ${index + 1})`, async () => {
    const value = fixture({ history, initialize: true });
    await assert.rejects(value.run(), /complete legacy migration baseline/);
    assert.deepEqual(value.calls, []);
  });
}
test("empty database requires explicit initialization", async () => {
  const value = fixture({ tables: 0, history: null });
  await assert.rejects(value.run(), /initialize_database=true/);
  assert.deepEqual(value.calls, []);
});
test("fresh initialization baselines only the frozen snapshot, then runs newer SQL normally", async () => {
  const value = fixture({ tables: 0, history: null, initialize: true });
  await value.run();
  assert.deepEqual(value.calls, [
    ["db", "execute", "--file", BASELINE_SQL],
    ...migrations
      .filter((name) => name <= LEGACY_BASELINE)
      .map((name) => ["migrate", "resolve", "--applied", name]),
    ["migrate", "deploy"],
  ]);
});
test("schema creation failure never records a baseline", async () => {
  const value = fixture({
    tables: 0,
    history: null,
    initialize: true,
    fail: "execute",
  });
  await assert.rejects(value.run(), /simulated database failure/);
  assert.deepEqual(value.calls, [["db", "execute", "--file", BASELINE_SQL]]);
});
test("baseline failure prevents migrate deploy", async () => {
  const value = fixture({
    tables: 0,
    history: null,
    initialize: true,
    fail: "resolve",
  });
  await assert.rejects(value.run(), /simulated database failure/);
  assert.deepEqual(value.calls, [
    ["db", "execute", "--file", BASELINE_SQL],
    ["migrate", "resolve", "--applied", migrations[0]],
  ]);
});
test("migration failure is propagated to stop the release", async () => {
  const value = fixture({ fail: "deploy" });
  await assert.rejects(value.run(), /simulated database failure/);
  assert.deepEqual(value.calls, [["migrate", "deploy"]]);
});
