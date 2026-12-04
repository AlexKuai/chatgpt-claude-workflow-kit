// Claude writes and revises its plan in a draft file the runner names, editing only what changes, and saves it from
// there; planning steps print less, and review handling stays one table instead of a new section per round.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {kit} from './kit-fixture.mjs';
import {fixtureContract} from './fixture-goals.mjs';

const REQUEST='0b7c1e2a-1111-4111-8111-111111111111';
const BODY='## 执行步骤\n1. 检查登录代码。\n2. 修改校验并补测试。\n\n## 评审意见处理\n| 来源 | 处理 | 理由 |\n|---|---|---|\n';
const prompts=p=>p.captured().filter(c=>c.method==='turn/start').map(c=>c.params.input[0].text);
const ref=f=>fs.readFileSync(new URL(`../.claude/${f}`,import.meta.url),'utf8');
const created=p=>p.call({action:'new',planner:'claude',requestId:REQUEST,suggestedTask:'demo',text:'修复登录错误密码校验'});
async function planned(p){
  const c=await created(p);fs.writeFileSync(c.draftFile,BODY);
  return p.call({action:'plan-save',ticket:c.ticket,fromDraft:true,contract:fixtureContract});
}
const planText=p=>fs.readFileSync(path.join(p.root,'.chatgpt-workflow/tasks/demo/plan.md'),'utf8');

test('a new Claude plan is written to the named draft file and saved from it',async t=>{
  const p=kit(t);const c=await created(p);
  assert.match(c.draftFile,/[\\/]tasks[\\/]demo[\\/]plan-drafts[\\/][0-9a-f-]{36}\.md$/);
  assert.ok(c.draftFile.includes(c.ticket));assert.equal(fs.existsSync(c.draftFile),false,'Claude creates it');
  assert.ok(fs.statSync(path.dirname(c.draftFile)).isDirectory());
  await assert.rejects(p.call({action:'plan-save',ticket:c.ticket,fromDraft:true,contract:fixtureContract}),e=>e.message.includes(path.basename(c.draftFile)));
  fs.writeFileSync(c.draftFile,'');
  await assert.rejects(p.call({action:'plan-save',ticket:c.ticket,fromDraft:true,contract:fixtureContract}),/草稿/);
  fs.writeFileSync(c.draftFile,BODY);
  await assert.rejects(p.call({action:'plan-save',ticket:c.ticket,fromDraft:true}),/contract|目标/i,'a new plan needs its goal');
  const s=await p.call({action:'plan-save',ticket:c.ticket,fromDraft:true,contract:fixtureContract});
  assert.equal(s.planSaved,true);assert.ok(planText(p).endsWith(BODY));
  const again=await p.call({action:'plan-save',ticket:c.ticket,fromDraft:true});assert.equal(again.planSaved,true,'a retry after saving only reports');
});
test('a revision starts from the current plan body, changes a part, and keeps the goal and the review',async t=>{
  const p=kit(t);await planned(p);
  const r=await p.call({action:'review-start',kind:'plan'});await p.call({action:'review-save',kind:'plan',ticket:r.ticket,text:'F1 [中] 补测试范围'});
  const s=await p.call({action:'plan-start',kind:'revise'});
  assert.equal(fs.readFileSync(s.draftFile,'utf8'),BODY,'the draft holds the plan body without the generated goal header');
  assert.equal((await p.call({action:'plan-start',kind:'revise'})).draftFile,s.draftFile,'the open ticket gives the same draft');
  fs.writeFileSync(s.draftFile,BODY.replace('补测试。','补测试，覆盖锁定后的错误密码。')+'| F1 | 采纳 | 补充测试范围 |\n');
  const saved=await p.call({action:'plan-save',ticket:s.ticket,fromDraft:true});
  assert.equal(saved.reviewCarriedOver,true,'the goal is unchanged, so the review carries over');
  assert.match(planText(p),/覆盖锁定后的错误密码/);assert.match(planText(p),/## 最终交付物\n- D1：/);
});
test('an interrupted save is retried from the saved copy without reading the draft again',async t=>{
  const p=kit(t);const c=await created(p);fs.writeFileSync(c.draftFile,BODY);
  assert.equal((await p.call({action:'status'})).authoring.draftFile,c.draftFile,'a resumed plan finds its draft');
  const state=path.join(p.root,'.chatgpt-workflow/tasks/demo/state.json');
  // The durable outbox is written before plan.md; simulate a crash right after it.
  const s=JSON.parse(fs.readFileSync(state,'utf8'));s.authoring.draft={plan:BODY,contract:fixtureContract,model:null};fs.writeFileSync(state,JSON.stringify(s));
  fs.rmSync(c.draftFile);
  assert.equal((await p.call({action:'plan-save',ticket:c.ticket})).planSaved,true);assert.ok(planText(p).endsWith(BODY));
});
test('draft files are written and edited without a prompt; nothing else is',async t=>{
  const p=kit(t);const c=await created(p);
  for(const tool_name of ['Write','Edit'])
    assert.equal((await p.hook({file_path:c.draftFile,content:'x',old_string:'a',new_string:'b'},{tool_name})).permissionDecision,'allow',tool_name);
  const dir=path.dirname(c.draftFile);
  for(const f of [path.join(dir,'notes.md'),c.draftFile.replace(/\.md$/,'xmd'),path.join(dir,'..','plan.md'),path.join(dir,'..','state.json'),path.join(p.root,'app.js')])
    for(const tool_name of ['Write','Edit'])assert.equal(await p.hook({file_path:f,content:'x'},{tool_name}),null,`${tool_name} ${f}`);
  assert.equal(await p.hook({file_path:c.draftFile,content:'x'},{tool_name:'Edit',permission_mode:'plan'}),null);
  for(const skill of ['claude-new','claude-plan','claude-revise-plan','chatgpt-resume'])
    assert.match(ref(`skills/${skill}/SKILL.md`),/matcher: "Bash\|PowerShell\|Write\|Edit"/,skill);
});
test('plan-save and the Codex plan review print no copy of the goal; plan-start still has it',async t=>{
  const p=kit(t);const saved=await planned(p);
  const start=await p.call({action:'plan-start',kind:'plan'});
  assert.ok(start.executionSummary.deliverables&&start.requirements,'Claude plans from the goal and requirements');
  await p.call({action:'plan-cancel',ticket:start.ticket});
  const review=await p.call({action:'codex-review-plan'});
  for(const [name,r] of Object.entries({saved,review})){
    for(const key of ['deliverables','allowedChanges','excludedChanges','acceptanceCriteria'])assert.equal(r.executionSummary[key],undefined,`${name}.${key}`);
    for(const key of ['delivery','requirements','runHistory','snapshotStatus','implementation'])assert.equal(r[key],undefined,`${name}.${key}`);
    assert.ok(r.executionSummary.kind&&r.executionSummary.planAuthor,name);
  }
  assert.ok(review.codexPlanReview?.file);assert.ok(review.lastRun.log&&review.lastRun.status,'the Codex run record stays whole');
});
test('revisions keep review handling in one table instead of a new section per round',async t=>{
  const p=kit(t);await p.plan();const r=await p.call({action:'review-start',kind:'plan'});
  await p.call({action:'review-save',kind:'plan',ticket:r.ticket,text:'F1 [中] 缺少回滚'});await p.call({action:'revise-plan'});
  assert.match(prompts(p).at(-1),/one cumulative review-handling table/);
  const doc=ref('skills/chatgpt/references/claude-planning.md');
  assert.match(doc,/`draftFile`/);assert.match(doc,/`fromDraft: true`/);assert.match(doc,/不整份重写/);
  assert.match(doc,/一张累计表/);assert.match(doc,/不按轮追加/);
});
