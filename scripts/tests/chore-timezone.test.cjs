const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");

async function probe() {
  const { Logger } = require("@nestjs/common");
  Logger.overrideLogger(false);
  const {
    ChoreService,
  } = require("../../apps/nestjs-core/dist/src/modules/chore/chore.service");
  const {
    ChoreCronService,
  } = require("../../apps/nestjs-worker/dist/src/modules/chore-cron/chore-cron.service");
  const now = new Date(process.argv[3]);
  const dueDate = new Date(now);
  dueDate.setHours(0, 0, 0, 0);
  const template = {
    id: "series",
    familyId: "family",
    parentId: "parent",
    kidId: "kid",
    title: "Calendar fixture",
    dueDate,
    alarmTime: null,
    endDate: null,
    excludedDates: [],
    repeatSchedule: ["MON", "TUE"],
  };
  const coreRows = [];
  const tx = {
    assignedChore: {
      async create({ data }) {
        coreRows.push(data);
        return { id: "series", ...data };
      },
    },
  };
  await Object.create(ChoreService.prototype).persistAssignment(
    tx,
    template,
    "kid",
    now,
  );
  let workerRows = [];
  const workerTx = {
    $queryRaw: () => Promise.resolve([{ locked: 1 }]),
    assignedChore: {
      findMany: ({ where }) => Promise.resolve(where.id ? [template] : []),
      createMany: ({ data }) => {
        workerRows = data;
        return Promise.resolve({ count: data.length });
      },
    },
  };
  await new ChoreCronService(
    {
      assignedChore: { findMany: () => Promise.resolve([template]) },
      $transaction: (work) => work(workerTx),
    },
    {},
  ).handleRecurringChores(now, "startup");
  process.stdout.write(
    JSON.stringify({
      core: coreRows
        .filter((row) => row.baseChoreId)
        .map((row) => row.dueDate.toISOString()),
      worker: workerRows.map((row) => row.dueDate.toISOString()),
    }),
  );
}

if (process.argv[2] === "--probe") {
  probe().catch(() => {
    console.error("Chore calendar probe failed");
    process.exitCode = 1;
  });
} else {
  const test = require("node:test");
  test("release Core and Worker generate the same Vietnam day across midnight", () => {
    const result = execFileSync(
      "docker",
      [
        "compose",
        "-f",
        "docker-compose.yml",
        "-f",
        "docker-compose.prod.yml",
        "-f",
        "docker-compose.release.yml",
        "--profile",
        "tunnel",
        "config",
        "--format",
        "json",
      ],
      {
        cwd: root,
        encoding: "utf8",
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          WORKER_TZ: "",
          DB_PASSWORD: "ci-fixture",
          RELEASE_IMAGE_PREFIX: "docker.io/fixture/findkids-chore-be",
          RELEASE_SHA: "c".repeat(40),
          CLOUDFLARE_TUNNEL_TOKEN: "ci-fixture",
        },
      },
    );
    const { services } = JSON.parse(result);
    const zone = services["nestjs-core"].environment.TZ;
    assert.equal(
      zone,
      "Asia/Ho_Chi_Minh",
      "Core must use the business timezone",
    );
    assert.equal(zone, services["nestjs-worker"].environment.TZ);
    for (const [now, expected] of [
      ["2026-12-07T16:30:00.000Z", "2026-12-07T16:59:59.999Z"],
      ["2026-12-07T17:30:00.000Z", "2026-12-08T16:59:59.999Z"],
    ]) {
      const actual = JSON.parse(
        execFileSync(process.execPath, [__filename, "--probe", now], {
          cwd: root,
          encoding: "utf8",
          windowsHide: true,
          env: { ...process.env, TZ: zone },
          stdio: ["ignore", "pipe", "pipe"],
        }),
      );
      assert.deepEqual(actual, { core: [expected], worker: [expected] });
    }
  });
}
