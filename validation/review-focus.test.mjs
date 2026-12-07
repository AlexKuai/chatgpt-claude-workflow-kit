// What the user adds after a review command is extra emphasis, not a narrower review; and a change the user
// still wants after a clean result review has a recorded way in: an approved suggestion, or a new plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read=f=>fs.readFileSync(new URL(`../${f}`,import.meta.url),'utf8');
const ref=f=>read(`.claude/skills/chatgpt/references/${f}`);

test('a review focus adds emphasis and never narrows what is reviewed',()=>{
  const review=ref('review.md');
  assert.match(review,/关注点.{0,40}附加重点.{0,20}不缩小评审范围/);
  assert.match(review,/只看某部分.{0,60}未检查范围.{0,30}检查不完整/);
});
test('a change the user asks for in a result review becomes an approved, numbered suggestion',()=>{
  const result=ref('review-result.md');
  assert.match(result,/用户在本次评审中直接提出的修改.{0,40}用户已批准.{0,30}R 编号/);
  assert.match(result,/超出交付目标.{0,40}`\/claude-plan` 或 `\/chatgpt-plan`/);
});
test('after a clean result review the status names both ways to change more',()=>{
  const row=ref('status.md').split('\n').find(l=>l.startsWith('| reviewed-code'));
  assert.match(row,/`\/claude-review-result`.*`\/chatgpt-fix`.*`\/claude-plan`/);
});
test('the README explains both points',()=>{
  const readme=read('README.zh-CN.md');
  assert.match(readme,/关注点不缩小评审范围/);
  assert.match(readme,/完整评审，另外按/);
  assert.match(readme,/成果评审通过后还想改/);
});
test('the README covers self-found issues and switching to another approach',()=>{
  const readme=read('README.zh-CN.md');
  assert.match(readme,/自己测出问题或想换方案/);
  assert.match(readme,/`\/claude-review-result 完整评审；另外我自测发现/);
  assert.match(readme,/放弃方案 A，改用方案 B.{0,40}撤掉方案 A 的改动/);
  assert.match(readme,/复制一份项目文件夹/);
});
