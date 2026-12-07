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
