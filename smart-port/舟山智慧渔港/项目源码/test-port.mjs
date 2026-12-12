import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile:false, server:{middlewareMode:true, hmr:false, watch:null},
  optimizeDeps:{noDiscovery:true}, appType:'custom',
});
try {
  const {engine} = await server.ssrLoadModule('/src/sim/index.ts');
  const {PortEngine} = await server.ssrLoadModule('/src/sim/engine.ts');
  const {SYSTEM_DOCS} = await server.ssrLoadModule('/src/sim/knowledge.ts');
  const {localAsk} = await server.ssrLoadModule('/src/ai/local.ts');
  const {runAll} = await server.ssrLoadModule('/src/ai/qa.ts');
  const cases = runAll(SYSTEM_DOCS);
  for (const r of cases) {
    assert.ok(r.refusalCorrect && !r.citationError, r.question);
    if (r.expect!=='refuse') assert.ok(r.hit, r.question);
    if (r.expect==='conflict') assert.ok(r.conflictIdentified,r.question);
  }
  console.log(cases.length+' built-in QA cases passed');
  function ask(q,intent,previous) {
    const a=localAsk(q,SYSTEM_DOCS,previous);
    assert.equal(a.intent,intent,q+' → '+a.text.slice(0,80));
    if (!a.refused) assert.ok(a.sources.length,q);
    return a;
  }
  const before = engine.metrics();
  const daily = ask('今天干了多少活呀','throughput-today');
  ask('那预计呢','forecast',daily);
  ask('这个月呢','throughput-month',daily);
  ask('还有多少货没处理','backlog');
  const ranked = ask('哪里最堵','pressure');
  const second = ask('第二个呢','terminal',ranked);
  assert.equal(second.locate.id, ranked.actions[1].id);
  ask('第四个呢','refuse',ranked);
  ask('帮忙查一下四号码头','refuse');
  assert.equal(ask('最清闲的码头','pressure').locate.id,ranked.actions.at(-1).id);
  const device = ask('帮忙看下岸桥3号','device-detail');
  assert.equal(device.locate.id,'QC-03');
  const alarms = ask('有哪些机器坏了','faults');
  assert.equal(ask('它什么时候能好','device-detail',alarms).locate.id,alarms.actions[0].id);
  const scoped=ask('那二号呢','faults',alarms);
  assert.ok(scoped.actions.every(a=>engine.deviceById(a.id).terminalId==='T2'));
  const waiting=ask('有哪些船在等','ships');
  assert.equal(waiting.actions.length,engine.ships.filter(s=>s.status==='anchored').length);
  const fish=ask('鱼在哪','find-cargo');
  assert.ok(fish.actions.every(a=>engine.jobById(a.id).content.includes('鱼')));
  const tuna=ask('那批吞拿鱼到哪了','find-cargo');
  assert.equal(ask('它现在在哪','container-detail',tuna).locate.id,tuna.locate.id);
  ask('发往火星港的货','refuse');
  ask('当前风有多大','env');
  ask('明天天气如何','refuse');
  ask('今天马头的吞土量','throughput-today');
  assert.deepEqual(engine.metrics(),before,'reading metrics must not alter the simulation');
  const restored = new PortEngine();
  restored.restore(engine.serialize());
  for(const key of ['time','totalJobs','monthCum','todayCum']) assert.equal(restored.metrics()[key],before[key],key);
  console.log('Follow-ups, filters, scope, source and simulation consistency checks passed');
} finally {
  await server.close();
}

