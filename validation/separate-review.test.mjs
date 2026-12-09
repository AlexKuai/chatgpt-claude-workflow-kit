// A Codex plan review runs in a conversation of its own, so it does not see the reasoning that wrote the plan.
// Planning, revision, implementation and fixes keep the task's conversation. planReviewer picks the recommended reviewer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {kit} from './kit-fixture.mjs';

const REVIEW='abcdef12-3456-4789-8abc-def123456789',SECOND='fedcba98-7654-4321-8fed-cba987654321';
const state=s=>JSON.parse(fs.readFileSync(path.join(s.paths.task,'state.json'),'utf8'));
const threadCalls=p=>p.captured().filter(c=>c.method==='thread/start'||c.method==='thread/resume');
const prompts=p=>p.captured().filter(c=>c.method==='turn/start').map(c=>c.params.input[0].text);

test('a Codex plan review starts its own conversation and leaves the task conversation alone',async t=>{
  const p=kit(t);const planned=await p.plan();const main=planned.threadId;
  assert.ok(main);
  const reviewed=await p.call({action:'codex-review-plan'},{newThread:REVIEW});
  const review=threadCalls(p).at(-1);
  assert.equal(review.method,'thread/start','the review does not resume the task conversation');
  assert.equal(review.params.sandbox,'read-only');
  assert.equal(reviewed.threadId,main,'the task conversation is unchanged');
  const s=state(reviewed);
  assert.equal(s.threadId,main);assert.equal(s.reviews.plan.threadId,REVIEW);assert.equal(s.lastRun.threadId,REVIEW);
  assert.ok(!(s.threadHistory||[]).length,'the review conversation is not recorded as a replacement');
  // The next review is another fresh conversation, told where the previous report is; the saved user decisions
  // already travel with every Codex request.
  await p.call({action:'codex-review-plan'},{newThread:SECOND});
  assert.equal(threadCalls(p).at(-1).method,'thread/start');
  const text=prompts(p).at(-1);
  assert.ok(text.includes(`Previous plan review report (read it from the project; check whether its findings were handled): ${s.reviews.plan.file}`),'the previous review report is named');
  assert.equal(state(reviewed).reviews.plan.threadId,SECOND);
  // Implementation goes back to the task conversation.
  await p.call({action:'approve'});await p.call({action:'implement'});
  const back=threadCalls(p).at(-1);
  assert.equal(back.method,'thread/resume');assert.equal(back.params.threadId,main);
});

test('planReviewer sets which plan review is recommended; the default stays crosswise and a wrong value is reported',async t=>{
  const cross=kit(t);await cross.plan();
  assert.equal((await cross.call({action:'status'})).executionSummary.recommendedPlanReview,'/claude-review-plan');
  const codex=kit(t,{config:{planReviewer:'codex'}});await codex.plan();
  assert.equal((await codex.call({action:'status'})).executionSummary.recommendedPlanReview,'/chatgpt-review-plan');
  const claude=kit(t,{config:{planReviewer:'claude'}});await claude.plan();
  assert.equal((await claude.call({action:'status'})).executionSummary.recommendedPlanReview,'/claude-review-plan');
  // A wrong value never stops a command: the default applies and status and doctor say why.
  const wrong=kit(t,{config:{planReviewer:'gpt'}});await wrong.plan();
  const summary=(await wrong.call({action:'status'})).executionSummary;
  assert.equal(summary.recommendedPlanReview,'/claude-review-plan');assert.match(summary.planReviewerSettingError,/planReviewer.*"gpt"/);
  assert.deepEqual((await codex.call({action:'doctor'})).planReviewer,{value:'codex'});
  assert.match((await wrong.call({action:'doctor'})).planReviewer.error,/cross/);
});

test('the review choice card offers both reviewers, recommended one first',()=>{
  const card=fs.readFileSync(new URL('../.claude/skills/chatgpt/references/review-choice.md',import.meta.url),'utf8');
  assert.match(card,/Codex 评审（独立会话）/);assert.match(card,/Claude 评审/);
  assert.match(card,/recommendedPlanReview.{0,40}排在第一/);
});
