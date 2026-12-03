// Requires built Core + generated Prisma Client and a local postgres:15-alpine image.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { readdirSync, readFileSync, writeFileSync, unlinkSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { ChoreService } = require('../dist/src/modules/chore/chore.service');
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();

async function main() {
  const secret = randomUUID(), dbName = 'vision_smoke';
  const id = docker('run', '--rm', '-d', '--pull=never', '--tmpfs', '/var/lib/postgresql/data',
    '-p', '127.0.0.1::5432', '-e', 'POSTGRES_PASSWORD=' + secret, '-e', 'POSTGRES_DB=' + dbName, 'postgres:15-alpine');
  assert.match(id, /^[0-9a-f]{64}$/);
  let db;
  try {
    const port = docker('port', id, '5432/tcp').match(/^127\.0\.0\.1:(\d+)$/)[1];
    for (let i = 0; i < 40; ++i) {
      try { docker('exec', id, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'); break; }
      catch { await new Promise(resolve => setTimeout(resolve, 500)); }
    }
    const dir = path.resolve(__dirname, '../prisma/migrations');
    const history = process.argv.includes('--history');
    const apply = sql => execFileSync('docker', ['exec','-i',id,'psql','-v','ON_ERROR_STOP=1','-U','postgres','-d',dbName],
      { input: sql, stdio:['pipe','ignore','pipe'] });
    if (!history) {
      // Immutable pre-v2 schema: old migrations cannot currently bootstrap an empty DB.
      const previous = execFileSync('git', ['show','5a3e76f269430f4dcb886aa6d7b86c815bb98b64:apps/nestjs-core/prisma/schema.prisma'],
        {cwd:__dirname});
      const fixture = path.join(tmpdir(), 'vision-smoke-' + randomUUID() + '.prisma');
      writeFileSync(fixture, previous, {flag:'wx'});
      try {
        apply(execFileSync(process.execPath,[require.resolve('prisma/build/index.js'),'migrate','diff',
          '--from-empty','--to-schema-datamodel',fixture,'--script']));
      } finally { unlinkSync(fixture); }
    }
    const migrations = history ? readdirSync(dir, {withFileTypes:true}).filter(d => d.isDirectory()).map(d => d.name).sort()
      : ['20261121090000_ai_review_attempts'];
    for (const migration of migrations) {
      try {
        apply(readFileSync(path.join(dir,migration,'migration.sql')));
      } catch (e) { console.error(migration, String(e.stderr).split('\n').find(l => l.includes('ERROR:'))); throw e; }
    }
    console.log('AI attempts migration applied to disposable PostgreSQL.');
    db = new PrismaClient({ datasourceUrl: `postgresql://postgres:${secret}@127.0.0.1:${port}/${dbName}` });
    const family = await db.family.create({data:{name:'Fixture'}});
    const user = role => db.user.create({data:{name:role,role,familyId:family.id}});
    const [kid,parent] = await Promise.all([user('KID'),user('PARENT')]);
    const chore = () => db.assignedChore.create({data:{familyId:family.id,kidId:kid.id,parentId:parent.id,
      title:'Fixture',starsReward:5,dueDate:new Date(),aiChoreType:'MAKE_BED',aiReview:true,requireProof:true}});
    let approve = false, queueUp = false;
    const jobs = new Set();
    const service = new ChoreService(db, {twoTierEnabled:true,isTwoTierTypeEnabled:()=>true,approvalThreshold:.8, analyzeChoreImage:async () => ({
      isApproved:approve,confidence:.9,detectedLabel:'bed',route:'VLM',feedback:'Con trải chăn nhé.',
      modelVersion:'findkids-vision-v2',message:approve?'AI_APPROVED':'AI_NOT_COMPLETED',
    })},{emitToFamily(){}},{queuePush: async (_,id) => {if (id) {if (!queueUp) throw Error('offline'); jobs.add(id);}}},{emit(){}});
    const submit = (c,id=randomUUID()) => service.submitChore(kid.id,family.id,c.id,{submissionId:id,proofImageUrl:'https://example.invalid/'+id});
    const a = await chore(), first = randomUUID();
    await submit(a,first); assert.equal((await submit(a,first)).aiAttemptCount,1);
    await submit(a); assert.equal((await submit(a)).status,'WAITING_APPROVAL');
    assert.equal(await db.choreReviewNotice.count(),1);
    queueUp=true; await service.retryReviewNotices();
    assert.equal(jobs.size,1); assert.equal(await db.choreReviewNotice.count(),0);
    const b = await chore(); approve=true;
    const same=randomUUID(); await Promise.allSettled([submit(b,same),submit(b,same)]);
    assert.equal((await submit(b,same)).status,'APPROVED');
    assert.equal(await db.transaction.count({where:{referenceId:b.id}}),1);
    assert.equal((await db.user.findUniqueOrThrow({where:{id:kid.id}})).starBalance,5);
    console.log('Three attempts, duplicate replay, outbox recovery and single concurrent star award passed.');
  } finally { try { await db?.$disconnect(); } finally { docker('stop',id); } }
}
main().catch(e => { console.error('Isolated smoke failed:', e.code || e.name, e.meta?.column || ''); process.exitCode=1; });
