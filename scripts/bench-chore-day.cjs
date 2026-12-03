// Run from BE after building nestjs-core. Never accepts a DB URL: all writes
// go to a new loopback-only, disposable PostgreSQL container owned by this run.
const {execFileSync} = require('node:child_process');
const {randomBytes} = require('node:crypto');
const {performance} = require('node:perf_hooks');
const path = require('node:path');
const assert = require('node:assert/strict');
const {PrismaClient} = require('@prisma/client');
const {ChoreService} = require('../apps/nestjs-core/dist/src/modules/chore/chore.service');
const {ChoreCronService} = require('../apps/nestjs-worker/dist/src/modules/chore-cron/chore-cron.service');
const root = path.resolve(__dirname, '..');
const docker = (...args) => execFileSync('docker', args, {encoding:'utf8',windowsHide:true}).trim();

async function main() {
  const password = randomBytes(24).toString('hex');
  const id = execFileSync('docker', ['run','--rm','--detach','--pull=never',
    '--publish','127.0.0.1::5432','--tmpfs','/var/lib/postgresql/data',
    '--env','POSTGRES_PASSWORD','postgres:15-alpine'], {
      env:{...process.env,POSTGRES_PASSWORD:password},encoding:'utf8',windowsHide:true,
    }).trim();
  assert.match(id,/^[0-9a-f]{64}$/);
  let db;
  try {
    const binding = docker('port',id,'5432/tcp').match(/^127\.0\.0\.1:(\d+)$/);
    assert.ok(binding);
    const url = 'postgresql://postgres:' + password + '@127.0.0.1:' + binding[1] + '/postgres';
    let ready = false;
    for(let i=0;i<40;i++) {
      try { docker('exec',id,'pg_isready','-h','127.0.0.1','-U','postgres'); ready = true; break; }
      catch { await new Promise(r=>setTimeout(r,250)); }
    }
    assert.ok(ready,'temporary PostgreSQL did not start');
    execFileSync(process.execPath,[require.resolve('prisma/build/index.js'),'db','push','--skip-generate','--schema','apps/nestjs-core/prisma/schema.prisma'],
      {cwd:root,env:{...process.env,DATABASE_URL:url},stdio:'pipe',windowsHide:true});
    db = new PrismaClient({datasourceUrl:url});
    const service = new ChoreService(db);
    const start = '2026-11-20T17:00:00.000Z', end = '2026-11-21T17:00:00.000Z';
    const historical = new Date('2026-08-10T00:00:00Z');
    for (const size of [100,1000,10000]) {
      const familyId='family-'+size, kidId='kid-'+size, parentId='parent-'+size;
      await db.family.create({data:{id:familyId,name:'fixture'}});
      await db.user.createMany({data:[{id:kidId,role:'KID'},{id:parentId,role:'PARENT'}].map(u=>({...u,familyId,name:'fixture'}))});
      for(let offset=0;offset<size;offset+=500) {
        const rows = Array.from({length:Math.min(500,size-offset)},(_,n)=>{
          const i=offset+n;
          return { id: size+'-'+i,familyId,kidId,parentId,title:'synthetic chore',starsReward:1,
            status:i===4?'WAITING_APPROVAL':i===5?'REJECTED':i===6?'PENDING':'APPROVED',
            dueDate:i<4 ? new Date(start) : i===7 ? new Date(end) : historical,
            ...(i===6?{repeatSchedule:['SAT']}: i===8?{repeatSchedule:[]}:{}),
          };
        });
        await db.assignedChore.createMany({data:rows});
      }
      await db.$executeRawUnsafe('ANALYZE "AssignedChore"');
      const all = ()=>db.assignedChore.findMany({where:{familyId,kidId},orderBy:{dueDate:'asc'}});
      const day = ()=>service.getKidChores(familyId,kidId,start,end);
      const old = await all(), current = await day();
      assert.equal(old.length,size);
      assert.deepEqual(current.map(r=>r.id).sort(),Array.from({length:7},(_,i)=>size+'-'+i).sort());
      const times=[[],[]];
      for(let i=0;i<5;i++) for(const idx of (i%2?[1,0]:[0,1])) {
        const t=performance.now(); await [all,day][idx](); times[idx].push(performance.now()-t);
      }
      console.log(JSON.stringify({history:size,rows:[old.length,current.length],
        jsonBytes:[old,current].map(r=>Buffer.byteLength(JSON.stringify(r))),
        prismaMedianMs:times.map(ts=>Number(ts.sort((a,b)=>a-b)[2].toFixed(2)))}));
    }
    // Use real overlapping transactions against synthetic data, no Redis or push.
    const template = await db.assignedChore.create({data:{
      familyId:'family-100',kidId:'kid-100',parentId:'parent-100',title:'race fixture',
      starsReward:1,dueDate:historical,repeatSchedule:['SUN','MON','TUE','WED','THU','FRI','SAT'],
    }});
    const mode = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV='development';
      await Promise.all([0,1].map(()=>new ChoreCronService(db,null).handleRecurringChores()));
    } finally { if(mode===undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV=mode; }
    const clones = await db.assignedChore.count({where:{baseChoreId:template.id}});
    assert.equal(clones,1);
    const plan = await db.$queryRaw`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT "baseChoreId" FROM "AssignedChore"
      WHERE "baseChoreId" = ${template.id} AND "createdAt" >= ${historical}`;
    const scan = plan[0]['QUERY PLAN'][0].Plan;
    console.log(JSON.stringify({concurrentCronClones:clones, probe:'single-template lookup, synthetic DB only',
      plan:scan['Node Type'], rows:scan['Actual Rows'], rowsFiltered:scan['Rows Removed by Filter'],
      sharedHitBlocks:scan['Shared Hit Blocks']}));
  } finally {
    try { if(db) await db.$disconnect(); } finally { docker('stop',id); }
  }
}
main().catch(error=>{console.error('Isolated benchmark failed:',error.code ?? error.name);process.exitCode=1;});
