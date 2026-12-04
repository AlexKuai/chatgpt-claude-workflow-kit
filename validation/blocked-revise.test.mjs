// When Codex stops before changing any file, its report already says what the plan got wrong: the plan can be
// revised from it directly, with no plan review needed to unlock the revision and no empty result to review.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {kit} from './kit-fixture.mjs';
import {fixtureContract} from './fixture-goals.mjs';

const prompts=p=>p.captured().filter(c=>c.method==='turn/start').map(c=>c.params.input[0].text);
const ref=f=>fs.readFileSync(new URL(`../.claude/skills/${f}`,import.meta.url),'utf8');
const blocked={outcome:'blocked',deliverables:[{id:'D1',status:'blocked',summary:'计划第 116 行的键类型规则与 .NET 8 不符',evidence:['plan.md:116']}],
  verification:[{description:'构建与测试',status:'blocked',evidence:['计划需先修正']}],unfinished:['修正计划后再实现'],changeExplanation:'未修改文件',report:'# 受阻\n计划第 116 行的键类型规则与 .NET 8 不符。'};
const execution=answer=>({answer:JSON.stringify(answer)});
// The field case: a revision carried the review over, so the review no longer matches the plan that ran.
async function ranBlocked(p,answer=blocked,scenario){
  await p.plan();let s=await p.call({action:'review-start',kind:'plan'});
  await p.call({action:'review-save',kind:'plan',ticket:s.ticket,text:'F1 [中] 补充回滚'});
  s=await p.call({action:'plan-start',kind:'revise'});
  await p.call({action:'plan-save',ticket:s.ticket,plan:'## 执行步骤\n已补充回滚。',contract:fixtureContract});
  await p.call({action:'approve'});
  return p.call({action:'implement'},scenario||execution(answer));
}

test('Claude revises a plan straight from a run that stopped before changing files',async t=>{
  const p=kit(t);const run=await ranBlocked(p);
  assert.equal(run.delivery.changesDetected,false);
  const status=await p.call({action:'status'});
  assert.equal(status.executionSummary.revisableFromRun,true);
  assert.equal(status.executionSummary.resultReview,'none');assert.equal(status.executionSummary.resultReviewNoChanges,true);
  assert.match(status.executionSummary.resultReviewNote,/可用 \/claude-revise-plan 按执行报告直接修订/);
  const s=await p.call({action:'plan-start',kind:'revise',text:'按执行报告修正'});
  assert.equal(s.sourceKind,'execution');
  assert.match(fs.readFileSync(s.sourceReviewFile,'utf8'),/键类型规则/);
  const saved=await p.call({action:'plan-save',ticket:s.ticket,plan:'## 执行步骤\n键类型按运行时类型相等。',contract:fixtureContract});
  assert.equal(saved.reviewCarriedOver,undefined);assert.equal(saved.reviewedRevision,null);
  await assert.rejects(p.call({action:'approve'}),/review/i,'the new revision was not reviewed');
  const approved=await p.call({action:'approve',withoutReview:true});assert.equal(approved.phase,'approved');
});
test('the execution report is preferred even while the old plan review still matches the plan',async t=>{
  const p=kit(t);await p.approved();await p.call({action:'implement'},execution(blocked));
  const s=await p.call({action:'plan-start',kind:'revise'});
  assert.equal(s.sourceKind,'execution');
});
test('Codex revises from the same report, and the revision keeps no review',async t=>{
  const p=kit(t);await ranBlocked(p);
  const r=await p.call({action:'revise-plan',text:'按执行报告修正'});
  const prompt=prompts(p).at(-1);
  assert.match(prompt,/Codex execution report \(stopped before changing any file/);assert.match(prompt,/键类型规则/);
  assert.equal(r.reviewedRevision,null);
});
for(const [name,setup,why] of [
  ['a completed run',p=>ranBlocked(p,{...blocked,outcome:'completed',deliverables:[{...blocked.deliverables[0],status:'completed'}]}),/没有受阻/],
  ['a run that changed files',p=>ranBlocked(p,blocked,{...execution(blocked),steps:[{write:path.join(p.root,'app.js'),content:'x'}]}),/改动了文件/],
])test(`${name} still needs a plan review, and the error names both ways forward`,async t=>{
  const p=kit(t);await setup(p);
  assert.equal((await p.call({action:'status'})).executionSummary.revisableFromRun,false);
  await assert.rejects(p.call({action:'plan-start',kind:'revise'}),e=>/stale/.test(e.message)&&/执行受阻且没有改动文件/.test(e.message)&&why.test(e.message));
  await assert.rejects(p.call({action:'revise-plan'}),/执行受阻且没有改动文件/);
});
test('an investigation report is a result to review, not a reason to skip the review',async t=>{
  const p=kit(t);
  await p.plan({answer:JSON.stringify({status:'ready',plan:'# 调研',questions:[],contract:{...fixtureContract,kind:'investigate',allowedChanges:[]}})});
  await p.call({action:'approve',withoutReview:true});await p.call({action:'implement'},execution(blocked));
  const s=await p.call({action:'status'});
  assert.equal(s.executionSummary.revisableFromRun,false);assert.equal(s.executionSummary.resultReviewNoChanges,undefined);
});
test('files changed after a run ended are named when the result review starts and before the next run',async t=>{
  const p=kit(t),holder=path.join(p.parent,'leftover.pid');t.after(()=>{try{process.kill(Number(fs.readFileSync(holder,'utf8')));}catch{/* already gone */}});
  await p.approved();await p.call({action:'implement'},{...execution(blocked),steps:[{leftover:holder}]});
  const status=await p.call({action:'status'});
  assert.match(status.delivery.warnings.join(),/残留进程.*常见于插件或 MCP 服务/);assert.doesNotMatch(status.delivery.warnings.join(),/它之后仍可能改动文件/);
  fs.writeFileSync(path.join(p.root,'late.txt'),'written after the run');
  const s=await p.call({action:'review-start',kind:'result'});
  assert.ok(s.warnings.some(w=>/执行结束后项目文件又有变化/.test(w)&&w.includes('late.txt')),JSON.stringify(s.warnings));
  await p.call({action:'review-save',kind:'result',ticket:s.ticket,text:'R1 [中] 待修'});
  const fix=await p.call({action:'fix',text:'R1'});
  assert.ok(fix.delivery.warnings.some(w=>/上次执行结束后项目文件又有变化/.test(w)&&w.includes('late.txt')),JSON.stringify(fix.delivery.warnings));
});
test('a result review without later changes says nothing extra',async t=>{
  const p=kit(t);await p.approved();await p.call({action:'implement'});
  const s=await p.call({action:'review-start',kind:'result'});
  assert.ok(!(s.warnings||[]).some(w=>/又有变化/.test(w)));
});
test('the Claude side reads the same rules',()=>{
  assert.match(ref('chatgpt/references/review-choice.md'),/`resultReviewNoChanges`/);
  assert.match(ref('chatgpt/references/status.md'),/之后的文件变化会在评审和下次执行时列出/);
  assert.match(ref('chatgpt/references/claude-planning.md'),/`sourceKind: execution`/);
  assert.match(ref('claude-revise-plan/SKILL.md'),/执行受阻且没有改动文件/);
  assert.match(ref('chatgpt/references/planning.md'),/执行受阻且没有改动文件/);
});
