// Less for Claude to read on each step, and less lost between Codex and Claude: what Codex actually ran reaches
// the result review, revisions keep what nobody asked to change, and decisions made in conversation reach Codex.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {kit} from './kit-fixture.mjs';

const prompts=p=>p.captured().filter(c=>c.method==='turn/start').map(c=>c.params.input[0].text);
const ref=f=>fs.readFileSync(new URL(`../.claude/skills/chatgpt/references/${f}`,import.meta.url),'utf8');
const HEAVY=['delivery','runHistory','snapshotStatus','implementation','requirements','questionHistory','reviewHistory','creation'];

test('steps that only record answers, a review or an approval print what that step needs, not the whole task',async t=>{
  const p=kit(t);await p.plan();
  let s=await p.call({action:'review-start',kind:'plan'});
  const approve=await (async()=>{await p.call({action:'review-save',kind:'plan',ticket:s.ticket,text:'通过'});return p.call({action:'approve'});})();
  await p.call({action:'implement'});
  s=await p.call({action:'review-start',kind:'result'});
  const asked=await p.call({action:'review-questions',kind:'result',ticket:s.ticket,questions:[{id:'q1',header:'取舍',question:'是否接受？',multiSelect:false,options:[]}]});
  const answered=await p.call({action:'review-record-answers',kind:'result',ticket:s.ticket,roundId:asked.reviewSession.pendingRoundId??asked.pendingRoundId,answers:[{id:'q1',answer:'接受'}]});
  const saved=await p.call({action:'review-save',kind:'result',ticket:s.ticket,text:'R1 [中] app.js:1 缺少边界检查'});
  const status=await p.call({action:'status'});
  for(const [name,r] of Object.entries({approve,asked,answered,saved})){
    for(const key of HEAVY)assert.equal(r[key],undefined,`${name}.${key}`);
    for(const key of ['deliverables','allowedChanges','excludedChanges','acceptanceCriteria'])assert.equal(r.executionSummary[key],undefined,`${name}.executionSummary.${key}`);
    assert.ok(r.executionSummary.planAuthor&&r.phase&&r.models&&r.paths&&r.stateFile,name);
    assert.deepEqual(Object.keys(r.lastRun).sort(),['action','id','model','status'],name);
    assert.ok(JSON.stringify(r).length<JSON.stringify(status).length*0.6,`${name} printed ${JSON.stringify(r).length} of ${JSON.stringify(status).length}`);
  }
  assert.ok(saved.reviews.code.file&&saved.reviews.code.ticket===s.ticket);
  assert.ok(answered.reviewSession,'the step\'s own state stays');
  assert.ok(status.delivery&&status.executionSummary.deliverables,'status still shows everything');
});
test('a plan review ticket leaves out the last delivery; a result review ticket keeps it',async t=>{
  const p=kit(t);await p.approved();await p.call({action:'implement'});
  const result=await p.call({action:'review-start',kind:'result'});assert.ok(result.delivery?.outcome);
  await p.call({action:'review-save',kind:'result',ticket:result.ticket,text:'通过'});
  await p.call({action:'plan',text:'补充'});
  const plan=await p.call({action:'review-start',kind:'plan'});
  assert.equal(plan.delivery,undefined);assert.ok(plan.executionSummary.deliverables,'the plan review still gets the contract');
  assert.ok(plan.requirements,'and the original requirements');
});
const ran=(id,command,exitCode)=>({note:'item/completed',params:{item:{type:'commandExecution',id,command,cwd:'.',status:exitCode===0?'completed':'failed',exitCode,durationMs:10,aggregatedOutput:'x'.repeat(5000)}}});
test('what Codex actually ran reaches the result review next to its own report',async t=>{
  const p=kit(t,{config:{checks:[{name:'单元测试',command:['npm','test']},{name:'lint',command:['npm','run','lint']}]}});await p.approved();
  const steps=[ran('c1','pwsh -Command "npm test"',1),ran('c2','pwsh -Command "npm test"',0),ran('c3','rg --files',0),
    ...Array.from({length:7},(_,i)=>ran(`f${i}`,`bad-${i}`,2)),{note:'item/completed',params:{item:{type:'webSearch',id:'w1',query:'q'}}},{note:'item/completed',params:{item:{type:'webSearch',id:'w2',query:'q'}}}];
  const r=await p.call({action:'implement'},{steps});
  const summary=r.delivery.commandSummary;
  assert.equal(summary.total,10);assert.equal(summary.failed,8);assert.equal(summary.webSearches,2);
  assert.deepEqual(summary.checks,[{name:'单元测试',ran:2,lastExitCode:0},{name:'lint',ran:0,lastExitCode:null}]);
  assert.equal(summary.failedCommands.length,5);assert.deepEqual(summary.failedCommands[0],{command:'pwsh -Command "npm test"',exitCode:1});
  const log=JSON.parse(fs.readFileSync(r.delivery.commandLog,'utf8'));
  assert.equal(log.commands.length,10);assert.deepEqual(log.commands[1],{command:'pwsh -Command "npm test"',exitCode:0,status:'completed',durationMs:10});
  assert.equal(log.webSearches,2);assert.ok(!JSON.stringify(log).includes('xxxxx'),'command output stays in the raw log');
  const start=await p.call({action:'review-start',kind:'result'});assert.deepEqual(start.delivery.commandSummary,summary);
});
test('a run without commands still says so',async t=>{
  const p=kit(t);await p.approved();const r=await p.call({action:'implement'});
  assert.deepEqual(r.delivery.commandSummary,{total:0,failed:0,webSearches:0,checks:[],failedCommands:[]});
  assert.ok(fs.existsSync(r.delivery.commandLog));
});
test('a revision keeps what the review and the user did not ask to change',async t=>{
  const p=kit(t);await p.plan();const s=await p.call({action:'review-start',kind:'plan'});
  await p.call({action:'review-save',kind:'plan',ticket:s.ticket,text:'F1 [中] 缺少回滚'});await p.call({action:'revise-plan',text:'F1 采纳'});
  const [plan,revise]=prompts(p);
  assert.match(revise,/keep every other part of the current plan as it is/);
  assert.match(revise,/do not shorten, summarize or drop content accepted in earlier rounds/);
  assert.doesNotMatch(plan,/keep every other part of the current plan/,'a first plan has nothing to keep');
});
test('the Claude side reads the same rules',()=>{
  const runner=ref('runner.md');
  assert.match(runner,/只返回本步相关的字段/);
  assert.match(runner,/用户在对话里说的决定/);
  const result=ref('review-result.md');
  assert.match(result,/`delivery\.commandSummary`/);assert.match(result,/未证实/);
  assert.match(ref('claude-planning.md'),/修订时只改评审意见和用户决定涉及的部分/);
});
