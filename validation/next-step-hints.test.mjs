// The hint shown when a result review or an implementation/fix ends names every way on, not just /chatgpt-fix:
// issues the user found by testing go through a new result review, and dropping the approach goes back to planning.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root=new URL('../',import.meta.url);
const read=f=>fs.readFileSync(new URL(f,root),'utf8');
const ref=f=>read(`.claude/skills/chatgpt/references/${f}`);
const links=name=>[...read(`.claude/skills/${name}/SKILL.md`).matchAll(/\]\(([^)]+\.md)\)/g)].map(m=>path.basename(m[1]));

test('a result review ends with fix, a re-review for self-found issues, and re-planning for another approach',()=>{
  const result=ref('review-result.md'),end=result.slice(result.indexOf('## 结束提示'));
  assert.ok(result.includes('## 结束提示'));
  assert.match(end,/`\/chatgpt-fix`/);
  assert.match(end,/自测.{0,30}`\/claude-review-result` 后写明/);
  assert.match(end,/换.{0,20}`\/chatgpt-plan` 或 `\/claude-plan`/);
});
test('an implementation or fix ends with the result review and both alternatives',()=>{
  const line=ref('execution.md').split('\n').find(l=>l.startsWith('实现或修复结束时'));
  assert.ok(line,'execution.md has the closing hint');
  assert.match(line,/`\/claude-review-result`.{0,40}自测.{0,30}写在它后面.{0,40}`\/chatgpt-plan` 或 `\/claude-plan`/);
});
test('plan-only review rules live in review-plan.md, read by the plan review only',()=>{
  const plan=ref('review-plan.md'),shared=ref('review.md');
  for(const s of ['check requirements and prior decisions','代码计划逐项核对','For plan changes'])
    assert.ok(plan.includes(s)&&!shared.includes(s),s);
  assert.ok(links('claude-review-plan').includes('review-plan.md'));
  assert.ok(!links('claude-review-result').includes('review-plan.md'));
  assert.match(ref('resume.md'),/\(review-plan\.md\)/);
  assert.match(ref('runner.md'),/\(review-plan\.md\)/);
});
test('the closing hint after an execution depends on how it ended',()=>{
  const line=ref('execution.md').split('\n').find(l=>l.startsWith('实现或修复结束时'));
  assert.match(line,/execution-failed.{0,60}先检查错误和实际文件/);
  assert.match(line,/`changesDetected=false`.{0,60}`\/claude-revise-plan`.{0,30}`\/chatgpt-revise-plan`/);
  // A blocked run that changed files has no basis for a revision (the runner refuses it unless the plan review is still valid).
  assert.match(line,/改了文件时不能用 revise-plan.{0,60}先 `\/claude-review-result`.{0,60}`\/chatgpt-plan` 或 `\/claude-plan`/);
  assert.match(ref('execution.md'),/新增范围回到 `\/chatgpt-plan` 或 `\/claude-plan`/);
});
test('a Codex revision that kept its review goes straight to implementation',()=>{
  const line=ref('planning.md').split('\n').find(l=>l.startsWith('6. Inspect the returned result'));
  assert.match(line,/planReview` is `current`.{0,80}only `\/chatgpt-implement`/);
});
test('status and runner messages name both planning routes',()=>{
  const row=ref('status.md').split('\n').find(l=>l.startsWith('| needs-code-review'));
  assert.match(row,/`\/chatgpt-plan` 或 `\/claude-plan`/);
  const runner=read('.claude/scripts/chatgpt-workflow.mjs');
  assert.ok(!runner.includes('/chatgpt-fix，或用 /chatgpt-plan 更新计划')&&!runner.includes('/chatgpt-fix 或 /chatgpt-plan。'));
  assert.equal(runner.match(/\/chatgpt-plan 或 \/claude-plan/g)?.length,2);
});
test('a clean result review and a review started from the planning card each say what comes next',()=>{
  const result=ref('review-result.md'),end=result.slice(result.indexOf('## 结束提示'));
  assert.match(end,/交付完成.{0,120}`\/chatgpt-new` 或 `\/claude-new`/);
  assert.match(end,/规划前.{0,40}卡片.{0,80}`\/chatgpt-fix`.{0,120}不能再.{0,10}修复/);
});
test('after /chatgpt-use, resume is suggested only when something is pending',()=>{
  const use=read('.claude/skills/chatgpt-use/SKILL.md');
  assert.match(use,/resumeOwner.{0,80}`\/chatgpt-resume`.{0,60}`\/chatgpt-status`/);
  assert.ok(!ref('runner.md').includes('`/chatgpt-resume` continues it'));
  assert.ok(!read('README.zh-CN.md').includes('第一次运行 `/chatgpt-use <任务ID>`，之后 `/chatgpt-resume`。'));
});
test('an interrupted Claude planning (quota used up, conversation cut off) resumes from the partly edited draft',()=>{
  assert.match(ref('claude-planning.md'),/恢复未完成的规划.{0,40}额度用完.{0,80}对比草稿和 `plan\.md`.{0,40}接着改完.{0,20}不整份重写/);
  const step=ref('resume.md').split('\n').find(l=>l.startsWith('4. `resumeOwner: claude-plan`'));
  assert.match(step,/compare the draft with plan\.md and continue editing it/);
  const readme=read('README.zh-CN.md');
  assert.match(readme,/\*\*Claude 额度用完或对话中断\*\*.{0,120}`\/chatgpt-resume`/);
});
test('a result review reads every changed code file and picks up files an earlier review left unread',()=>{
  const result=ref('review-result.md'),code=result.slice(result.indexOf('## 代码评审'),result.indexOf('## 网页交互'));
  assert.match(code,/篇幅.{0,40}不是.{0,10}理由/);
  assert.match(code,/抽查不算已读/);
  assert.match(code,/上一份成果评审.{0,20}未读.{0,40}一并读完/);
  const end=result.slice(result.indexOf('## 结束提示'));
  assert.match(end,/未读的代码文件.{0,40}先.{0,10}`\/claude-review-result`.{0,10}补读/);
});
