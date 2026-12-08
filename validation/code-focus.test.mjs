// Code work gets design points in the plan, checks against them in review, and tests and project checks in execution.
// Documents follow the same commands; these rules only add what code needs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {kit} from './kit-fixture.mjs';

const prompts=p=>p.captured().filter(c=>c.method==='turn/start').map(c=>c.params.input[0].text);
const reviewed=async p=>{
  await p.approved();await p.call({action:'implement'});
  const s=await p.call({action:'review-start',kind:'result'});
  await p.call({action:'review-save',kind:'result',ticket:s.ticket,text:'R1 [中] app.js:1 缺少边界检查'});
};
const checks=[{name:'单元测试',command:['npm','test']},{name:'lint',command:['npm','run','lint']}];

test('a plan that changes code must carry design points, and the Codex plan review checks each one',async t=>{
  const p=kit(t);await p.plan();await p.call({action:'codex-review-plan'});
  const [plan,review]=prompts(p);
  assert.match(plan,/## 设计要点/);
  assert.equal(dimensions().length,13);
  for(const item of dimensions()){assert.ok(plan.includes(item),`plan: ${item}`);assert.ok(review.includes(item),`review: ${item}`);}
  assert.match(plan,/not needed for document-only work/);assert.match(plan,/one line per item for a small change/);assert.match(plan,/group the items that do not apply into one line with each reason/);
  assert.match(review,/check its 设计要点 item by item against the source/);assert.match(review,/missing item that matters is major/);
  assert.match(review,/over-engineering .{0,40}is also a finding/);
});
// The dimension list lives in engineering.md for Claude; the Codex prompts must name the same dimensions.
const engineering=()=>fs.readFileSync(new URL('../.claude/skills/chatgpt/references/engineering.md',import.meta.url),'utf8');
const dimensions=()=>[...engineering().matchAll(/^\| \d+ [^|（]+（([a-z ,-]+)）/gm)].map(m=>m[1]);
test('implementation and fixes follow the design points and cover errors, resources, security, duplication and measured performance',async t=>{
  const p=kit(t);await reviewed(p);await p.call({action:'fix',text:'R1'});
  for(const prompt of prompts(p).slice(-2)){
    assert.match(prompt,/follow the plan's 设计要点 and explain any deviation in changeExplanation/);
    assert.match(prompt,/handle error paths and release resources/);
    assert.match(prompt,/do not introduce security weaknesses/);
    assert.match(prompt,/do not copy logic that already exists/);
    assert.match(prompt,/when the plan sets a performance budget, measure it and report the result/);
  }
});
test('Claude plans, plan reviews and result reviews use the same engineering dimensions',()=>{
  const ref=f=>fs.readFileSync(new URL(`../.claude/skills/chatgpt/references/${f}`,import.meta.url),'utf8');
  assert.match(engineering(),/不适用的写一句原因/);assert.match(engineering(),/过度设计/);
  assert.match(ref('claude-planning.md'),/## 设计要点.{0,40}\[engineering\.md\]\(engineering\.md\)/);
  assert.match(ref('review-plan.md'),/\[engineering\.md\]\(engineering\.md\).{0,80}过度设计/);
  const result=ref('review-result.md'),code=result.slice(result.indexOf('## 代码评审'),result.indexOf('## 网页交互'));
  assert.match(code,/对照 \[engineering\.md\]\(engineering\.md\) 的各维度/);
  assert.match(result,/工程维度：逐项结论/);
  for(const name of ['claude-new','claude-plan','claude-revise-plan','claude-review-plan','claude-review-result'])
    assert.match(fs.readFileSync(new URL(`../.claude/skills/${name}/SKILL.md`,import.meta.url),'utf8'),/\]\([^)]*engineering\.md\)/,name);
});
test('implementation and fixes keep tests and project conventions and report every check they ran',async t=>{
  const p=kit(t);await reviewed(p);await p.call({action:'fix',text:'R1'});
  const all=prompts(p),[implement,fix]=all.slice(-2);
  for(const prompt of [implement,fix]){
    assert.match(prompt,/add or update tests that cover the change/);
    assert.match(prompt,/follow the project's existing structure, naming and style/);
    assert.match(prompt,/never delete, skip or weaken existing tests or assertions/);
    assert.match(prompt,/list each check command you actually ran with its result/);
    assert.doesNotMatch(prompt,/Project checks configured/,'no checks section without configuration');
  }
  const s=await p.call({action:'status'});assert.deepEqual(s.projectChecks,{checks:[]});
});
test('configured project checks reach planning, execution, fixes, status and the result review ticket',async t=>{
  const p=kit(t,{config:{checks}});await reviewed(p);await p.call({action:'fix',text:'R1'});
  const all=prompts(p),plan=all[0],[implement,fix]=all.slice(-2);
  for(const prompt of [plan,implement,fix]){
    assert.match(prompt,/Project checks configured by the user/);
    assert.ok(prompt.includes('单元测试: ["npm","test"]'));assert.ok(prompt.includes('lint: ["npm","run","lint"]'));
  }
  assert.deepEqual((await p.call({action:'status'})).projectChecks,{checks});
  const start=await p.call({action:'review-start',kind:'result'});assert.deepEqual(start.projectChecks,{checks});
});
for(const bad of [[{name:'',command:['npm','test']}],[{name:'测试',command:'npm test'}],{test:'npm test'},[{name:'测试',command:[]}]])
  test(`invalid checks ${JSON.stringify(bad)} stop execution before Codex starts; status and doctor report it`,async t=>{
    // Planning still runs without the checks section; the configuration is part of the reviewed files.
    const p=kit(t,{config:{checks:bad}});await p.approved();
    assert.doesNotMatch(prompts(p)[0],/Project checks configured/);
    const before=prompts(p).length;
    await assert.rejects(p.call({action:'implement'}),/checks/);
    assert.equal(prompts(p).length,before,'no turn was started');
    assert.match((await p.call({action:'status'})).projectChecks.error,/checks/);
    assert.match((await p.call({action:'doctor'})).projectChecks.error,/checks/);
  });
test('the Claude side reads the same rules: plans, plan reviews, result reviews and the configuration guide',()=>{
  const ref=f=>fs.readFileSync(new URL(`../.claude/skills/chatgpt/references/${f}`,import.meta.url),'utf8');
  assert.match(ref('claude-planning.md'),/## 设计要点/);
  assert.match(ref('review-plan.md'),/代码计划逐项核对“设计要点”/);
  const result=ref('review-result.md');
  assert.match(result,/是否符合计划的“设计要点”/);assert.match(result,/`projectChecks\.checks` 有命令时在项目根目录逐条运行/);
  assert.match(ref('internals.md'),/"checks":\[\{"name":"单元测试","command":\["npm","test"\]\}/);
  assert.match(fs.readFileSync(new URL('../README.zh-CN.md',import.meta.url),'utf8'),/"checks"/);
});
