/* Re-runnable Chapter 5 tests. Only writes to a dedicated localhost database. */
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const os = require('node:os');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const args = process.argv.slice(2);
const full = args.includes('--full');
const integrationOnly = args.includes('--integration-only');
const ucArg = args.find(x => x.startsWith('--uc='));
const uc = ucArg ? ucArg.slice(5).toUpperCase() : 'ALL';
if (!['ALL','ADD','SUB','APP','BUY','JOIN'].includes(uc)) throw new Error('Use --uc=ADD|SUB|APP|BUY|JOIN|ALL');
const stamp = new Date().toISOString().replace(/[:.]/g,'-');
const dir = path.join(root,'test-results','defense',stamp);
fs.mkdirSync(dir,{recursive:true});
const env = {...process.env, FORCE_COLOR:'0', NO_COLOR:'1', NODE_ENV:'test', TZ:'Asia/Ho_Chi_Minh'};
let secrets=[];
const safe = text => {
  let t=String(text).replace(/postgres(?:ql)?:\/\/[^\s"']+/g,'[LOCAL_TEST_DATABASE_URL]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,'[JWT_REDACTED]');
  for(const v of secrets) if(v && v.length>3)t=t.split(v).join('[REDACTED]');
  return t;
};
const summary={startedAt:new Date().toISOString(),mode:full?'full':'quick',uc,
  database:'localhost/findkids_defense_tests?schema=chapter5_fixture',
  scope:'HTTP + real PostgreSQL; Redis sessions, AI response, rate limiter and notifications mocked in integration suite',
  runtime:{node:process.version,os:`${os.type()} ${os.release()}`,cpu:os.cpus()[0].model,ramGiB:Number((os.totalmem()/2**30).toFixed(1))},steps:[]};
function save(){fs.writeFileSync(path.join(dir,'summary.json'),JSON.stringify(summary,null,2));}
function command(name,exe,argv,cwd=root,extraEnv={}){
  console.log(`\n[${name}]`);
  const start=Date.now();
  const r=cp.spawnSync(exe,argv,{cwd,env:{...env,...extraEnv},encoding:'utf8',maxBuffer:32*1024*1024,windowsHide:true});
  const log=safe((r.stdout||'')+'\n'+(r.stderr||'')+(r.error?'\n'+r.error.message:''));
  fs.writeFileSync(path.join(dir,`${name}.log`),log);
  process.stdout.write(log.slice(-6500));
  summary.steps.push({name,exitCode:r.status,elapsedMs:Date.now()-start,log:`${name}.log`});save();
  if(r.status!==0)throw new Error(`${name} failed; see ${path.join(dir,`${name}.log`)}`);
  return log;
}
function jest(name,workspace,files,extra=[]){
  return command(name,process.execPath,[path.join(root,'node_modules/jest/bin/jest.js'),'--runInBand',...files,
    '--json',`--outputFile=${path.join(dir,`${name}.json`)}`,...extra],path.join(root,workspace));
}
async function prepare(){
  const dotenv=require('dotenv');
  const parsed={};
  for(const f of ['.env','apps/nestjs-core/.env']){
    const p=path.join(root,f);if(fs.existsSync(p))Object.assign(parsed,dotenv.parse(fs.readFileSync(p)));
  }
  const source=process.env.DEFENSE_LOCAL_DATABASE_URL||parsed.DATABASE_URL;
  if(!source)throw new Error('Configure local DATABASE_URL in apps/nestjs-core/.env or DEFENSE_LOCAL_DATABASE_URL.');
  const url=new URL(source);
  if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw new Error('Only localhost is allowed. Production/remote URLs are refused.');
  secrets=[url.password,decodeURIComponent(url.password)];
  const {PrismaClient}=require('@prisma/client');
  const admin=new URL(url);admin.pathname='/postgres';admin.search='';
  const db=new PrismaClient({datasourceUrl:admin.toString(),log:[]});
  try{
    const rows=await db.$queryRawUnsafe("SELECT datname FROM pg_database WHERE datname='findkids_defense_tests'");
    if(!rows.length)await db.$executeRawUnsafe('CREATE DATABASE "findkids_defense_tests"');
    const version=await db.$queryRawUnsafe('SHOW server_version');summary.runtime.postgres=version[0].server_version;
  }finally{await db.$disconnect();}
  url.pathname='/findkids_defense_tests';url.search='?schema=chapter5_fixture';
  env.DATABASE_URL=url.toString();env.CHAPTER5_TEST_DATABASE_URL=url.toString();
  env.CHAPTER5_CONCURRENCY_RUNS=full?'30':'1';env.CHAPTER5_BENCHMARK=full?'1':'0';
  summary.commit=cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  const spec=path.join(root,'apps/nestjs-core/test/chapter-5.e2e-spec.ts');
  summary.integrationSpecSha256=crypto.createHash('sha256').update(fs.readFileSync(spec)).digest('hex');
  command('prepare-schema',process.execPath,[path.join(root,'node_modules/prisma/build/index.js'),'db','push','--skip-generate','--schema','apps/nestjs-core/prisma/schema.prisma']);
}
(async()=>{
  try{
    await prepare();
    const filter={ADD:'ADD-|FLOW-02',SUB:'SUB-|FLOW-',APP:'APP-|FLOW-01',BUY:'BUY-|FLOW-01',JOIN:'JOIN-|FLOW-01'};
    jest('integration','apps/nestjs-core',['--config','test/jest-e2e.json','chapter-5.e2e-spec.ts'],uc==='ALL'?[]:['--testNamePattern',filter[uc]]);
    if(integrationOnly){summary.success=true;return;}
    jest('unit-core','apps/nestjs-core',['chore-batch.spec.ts','chore.service.spec.ts','shop.service.spec.ts','auth.service.spec.ts']);
    jest('unit-worker','apps/nestjs-worker',['chore-cron.service.spec.ts']);
    const ai=path.join(root,'apps/fastapi-ai');
    const python=[path.join(ai,'.venv/Scripts/python.exe'),path.join(ai,'.venv/bin/python')].find(fs.existsSync);
    if(!python)throw new Error('AI virtual environment missing; see README.');
    summary.runtime.python=cp.execFileSync(python,['--version'],{encoding:'utf8',windowsHide:true}).trim();save();
    command('unit-ai',python,['-m','unittest','discover','-s','tests','-p','test_*.py'],ai);
    command('ai-smoke',python,['scripts/smoke_model.py'],ai,{TWO_TIER_VISION:'false',AI_GRPC_PORT:'55061'});
    summary.success=true;
  }catch(error){summary.success=false;summary.error=safe(error.message);console.error(summary.error);process.exitCode=1;}
  finally{summary.finishedAt=new Date().toISOString();save();console.log(`\nResults: ${dir}`);}
})();
