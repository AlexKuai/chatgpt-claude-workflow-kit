// Token savings that keep every review rule: implementation and fixes get the plan without its review-handling
// record, a resume sends a short state instead of every history list, revisions keep the plan current instead of
// appending per version, and each Codex run records the tokens it used.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {execute} from '../.claude/scripts/chatgpt-workflow.mjs';
import {kit} from './kit-fixture.mjs';
import {fixtureContract} from './fixture-goals.mjs';

const PLAN='## 执行步骤\n做甲功能\n## 评审意见处理\n| F1 | 不采纳 | 理由乙 |\n## 验证\n跑全部测试';
const planned={answer:JSON.stringify({status:'ready',plan:PLAN,questions:[],contract:fixtureContract})};
const prompts=p=>p.captured().filter(c=>c.method==='turn/start').map(c=>c.params.input[0].text);
const usage=(total,last)=>({note:'thread/tokenUsage/updated',params:{tokenUsage:{total,last,modelContextWindow:258400}}});
const t=(input,cached,output)=>({totalTokens:input+output,inputTokens:input,cachedInputTokens:cached,outputTokens:output,reasoningOutputTokens:0});
async function approve(p){
  const s=await p.call({action:'review-start',kind:'plan'});
  await p.call({action:'review-save',kind:'plan',ticket:s.ticket,text:'通过'});await p.call({action:'approve'});
}

test('implementation and fixes get the plan without its review-handling record; planning and plan reviews keep it',async t0=>{
  const p=kit(t0);await p.plan(planned);
  await p.call({action:'codex-review-plan'});
  assert.match(prompts(p).at(-1),/理由乙/,'a plan review sees why findings were accepted or rejected');
  await approve(p);await p.call({action:'implement'});
  const text=prompts(p).at(-1);
  assert.match(text,/做甲功能/);assert.match(text,/跑全部测试/);assert.doesNotMatch(text,/理由乙/);
  assert.match(text,/Omitted 1 review-handling section/);
  assert.match(fs.readFileSync(path.join(p.root,'.chatgpt-workflow/tasks/demo/plan.md'),'utf8'),/理由乙/,'plan.md itself is unchanged');
  await p.call({action:'plan',text:'继续'},planned);
  assert.match(prompts(p).at(-1),/理由乙/,'planning keeps the whole plan');
});

test('a resume sends a short state, not every history list, and names state.json for the rest',async t0=>{
  const p=kit(t0);const s=await p.plan();await p.call({action:'resume'});
  const text=prompts(p).at(-1);
  for(const key of ['"runHistory"','"reviewHistory"','"authoringHistory"','"questionHistory"'])assert.ok(!text.includes(key),key);
  assert.match(text,/"recentRuns"/);assert.ok(text.includes(path.join(s.paths.task,'state.json')));
  assert.match(text,/Saved plan:/);
});

test('each app-server run records the tokens it used, and status adds them up for the task',async t0=>{
  const p=kit(t0);
  const first=await p.plan({steps:[usage(t(1000,800,100),t(1000,800,100)),{note:'item/started',params:{item:{type:'contextCompaction',id:'c1'}}},usage(t(3000,2500,300),t(2000,1700,200))]});
  assert.deepEqual(first.lastRun.tokens,{input:3000,cachedInput:2500,output:300,reasoningOutput:0,requests:2,compactions:1,contextWindow:258400});
  // The thread totals carry the earlier run; only this run's share is counted.
  await p.call({action:'codex-review-plan'},{steps:[usage(t(5000,3000,400),t(2000,1000,100)),usage(t(6000,3900,450),t(1000,900,50))]});
  const s=await p.call({action:'status'});
  assert.deepEqual(s.codexTokens.lastRun,{input:3000,cachedInput:1900,output:150,reasoningOutput:0,requests:2,compactions:0,contextWindow:258400});
  assert.deepEqual(s.codexTokens.task,{runs:2,unknownRuns:0,input:6000,cachedInput:4400,output:450,compactions:1});
  // A run without usage events is unknown, not zero.
  await p.call({action:'resume'});
  const after=await p.call({action:'status'});
  assert.equal(after.codexTokens.lastRun,null);assert.equal(after.codexTokens.task.unknownRuns,1);
});

test('codex exec runs record the usage of the completed turn',async t0=>{
  const root=fs.mkdtempSync(path.join(process.env.CHATGPT_TEST_TMP||os.tmpdir(),'tokens-'));
  t0.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.writeFileSync(path.join(root,'app.txt'),'base');
  const s=await execute(root,{sessionId:'tokens-session',action:'new',task:'demo',text:'实现功能'},{command:[process.execPath,fileURLToPath(new URL('./fake-codex.mjs',import.meta.url))],
    env:{CHATGPT_KIT_TRANSPORT:'exec',FAKE_USAGE:JSON.stringify({input_tokens:900,cached_input_tokens:600,output_tokens:70,reasoning_output_tokens:5})}});
  assert.deepEqual(s.lastRun.tokens,{input:900,cachedInput:600,output:70,reasoningOutput:5,requests:null,compactions:null,contextWindow:null});
});

test('revisions keep the plan current: withdrawn designs leave the body and new content joins its section',()=>{
  const runner=fs.readFileSync(new URL('../.claude/scripts/chatgpt-workflow.mjs',import.meta.url),'utf8');
  assert.match(runner,/CURRENT_PLAN=.*withdrew or replaced.*instead of appending/);
  const doc=fs.readFileSync(new URL('../.claude/skills/chatgpt/references/claude-planning.md',import.meta.url),'utf8');
  assert.match(doc,/撤回或取代的设计.*删/);assert.match(doc,/并入对应主题/);
});

test('stage hints suggest /compact so a long Claude conversation does not carry into the next step',()=>{
  const read=f=>fs.readFileSync(new URL('../.claude/skills/chatgpt/references/'+f,import.meta.url),'utf8');
  for(const f of ['review-result.md','execution.md'])assert.match(read(f),/\/compact/,f);
  const readme=fs.readFileSync(new URL('../README.zh-CN.md',import.meta.url),'utf8');
  assert.match(readme,/### Token 消耗与节省/);assert.match(readme,/\/compact/);assert.match(readme,/\/cost/);
});
