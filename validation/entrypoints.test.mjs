import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const actions=['new','plan','revise-plan','implement','fix','resume','status','use','doctor','unlock'];
test('all daily actions have distinct discoverable entry Skills and valid shared references',()=>{
 for(const action of actions){
  const dir=path.join(root,'.claude','skills',`chatgpt-${action}`);
  const text=fs.readFileSync(path.join(dir,'SKILL.md'),'utf8');
  assert.ok(text.startsWith(`---\nname: chatgpt-${action}\n`));
  assert.ok(text.includes(`Fixed runner action: \`${action}\``));
  for(const match of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g))assert.ok(fs.existsSync(path.resolve(dir,match[1])));
  assert.ok(!/^(model|context):/m.test(text.split('---')[1]));
 }
});
test('plan and result reviews have discoverable current-model inline entry Skills',()=>{
 for(const kind of ['plan','result']){
  const text=fs.readFileSync(path.join(root,'.claude','skills',`claude-review-${kind}`,'SKILL.md'),'utf8');
  assert.ok(text.startsWith(`---\nname: claude-review-${kind}\n`));
  assert.ok(text.includes(`Fixed review kind: \`${kind}\``));assert.ok(!/^(model|context):/m.test(text.split('---')[1]));
 }
});
test('public help entry has no dispatch table and the shared question workflow remains accessible',()=>{
 const dir=path.join(root,'.claude','skills','chatgpt');
 const text=fs.readFileSync(path.join(dir,'SKILL.md'),'utf8');
 assert.ok(text.includes('HELP AND STATUS ONLY'));assert.ok(!text.includes('## Dispatch'));
 for(const f of ['commands.md','runner.md','planning.md','claude-planning.md','codex-run.md','review-choice.md','execution.md','resume.md','review.md','review-plan.md','review-result.md','review-browser.md','status.md','internals.md'])assert.ok(fs.existsSync(path.join(dir,'references',f)));
});
const skillMeta=name=>fs.readFileSync(path.join(root,'.claude','skills',name,'SKILL.md'),'utf8').split('---')[1];
const entries=fs.readdirSync(path.join(root,'.claude','skills'));
test('every entry that calls the runner registers the same permission gate; nothing else is hooked',()=>{
  for(const name of entries.filter(n=>n!=='claude-review')){
    // Claude-planning entries also edit the plan draft in place.
    const drafting=['claude-new','claude-plan','claude-revise-plan','chatgpt-resume'].includes(name),raw=skillMeta(name);
    assert.equal(raw.includes('matcher: "Bash|PowerShell|Write|Edit"'),drafting,name);
    const meta=raw.replace('matcher: "Bash|PowerShell|Write|Edit"','matcher: "Bash|PowerShell|Write"');
    assert.match(meta,/\nhooks:\n  PreToolUse:\n    - matcher: "Bash\|PowerShell\|Write"\n      hooks:\n        - type: command\n          command: node\n          args: \["\$\{CLAUDE_PROJECT_DIR\}\/\.claude\/scripts\/permission-gate\.mjs"\]\n/,name);
    assert.equal(meta.match(/type: command/g).length,1,name);
  }
  assert.ok(!skillMeta('claude-review').includes('hooks:'));
  assert.ok(!fs.existsSync(path.join(root,'.claude/settings.json')));
});
test('entries that write, switch tasks or clear locks can only be started by the user',()=>{
  const manual=new Set(['chatgpt-new','chatgpt-plan','chatgpt-revise-plan','chatgpt-implement','chatgpt-fix','chatgpt-use','chatgpt-unlock','claude-new','claude-plan','claude-revise-plan']);
  for(const name of entries)assert.equal(/^disable-model-invocation: true$/m.test(skillMeta(name)),manual.has(name),name);
});
test('only the writing entries and the browser review pre-approve tools, narrowly',()=>{
  for(const name of entries){
    const tools=skillMeta(name).match(/^allowed-tools: (.+)$/m)?.[1];
    if(['chatgpt-implement','chatgpt-fix'].includes(name)){
      assert.equal(tools,'Bash(node "${CLAUDE_SKILL_DIR}/../../scripts/chatgpt-workflow.mjs" --request-file *) PowerShell(node "${CLAUDE_SKILL_DIR}/../../scripts/chatgpt-workflow.mjs" --request-file *)',name);
    }else if(name==='claude-review-result'){
      assert.match(tools,/mcp__playwright__browser_snapshot/);assert.ok(!/evaluate|run_code|file_upload|Bash|Write/.test(tools));
    }else assert.equal(tools,undefined,name);
  }
});
test('each entry links only the protocol it needs, keeping the Claude-side reading small',()=>{
  // Every byte here is read by Claude on each command; the budgets keep that cost from creeping back.
  const linked=name=>{
    const dir=path.join(root,'.claude','skills',name),text=fs.readFileSync(path.join(dir,'SKILL.md'),'utf8');
    return [...new Set([...text.matchAll(/\]\(([^)]+\.md)\)/g)].map(m=>path.resolve(dir,m[1])))];
  };
  const bytes=name=>linked(name).reduce((n,f)=>n+fs.statSync(f).size,0);
  for(const name of entries){
    assert.ok(!linked(name).some(f=>path.basename(f)==='workflow.md'),name);
    // /chatgpt lists all 18 commands and the per-stage model line, so its help is a little larger than the other read-only entries.
    const limit=name==='chatgpt'?22500:['chatgpt-status','chatgpt-doctor','chatgpt-use','chatgpt-unlock','claude-review'].includes(name)?20000:36000;
    assert.ok(bytes(name)<=limit,`${name}: ${bytes(name)} bytes of linked protocol (limit ${limit})`);
  }
  for(const name of ['chatgpt-plan','chatgpt-implement','claude-plan'])assert.ok(linked(name).some(f=>f.endsWith('review-choice.md')),name);
  // Result-only rules (code review, browser check, coverage and verification records) are read only by the result review.
  assert.ok(linked('claude-review-result').some(f=>f.endsWith('review-result.md')));
  assert.ok(!linked('claude-review-plan').some(f=>f.endsWith('review-result.md')));
  // The browser rules are read only when the result involves web interaction (or the user asks for a browser check);
  // the pointer in review-result.md makes reading them mandatory then, and the total for a web review keeps its own cap.
  const browserFile=path.join(root,'.claude/skills/chatgpt/references/review-browser.md'),browser=fs.statSync(browserFile).size;
  assert.ok(!linked('claude-review-result').some(f=>f.endsWith('review-browser.md')));
  assert.match(fs.readFileSync(browserFile,'utf8'),/## 网页交互的 Playwright MCP 验收/);
  assert.match(fs.readFileSync(path.join(root,'.claude/skills/chatgpt/references/review-result.md'),'utf8'),/网页交互，或用户要求浏览器验证.{0,30}时，必须先读取 \[review-browser\.md\]\(review-browser\.md\)/);
  assert.ok(bytes('claude-review-result')+browser<=41000,`a web result review reads ${bytes('claude-review-result')+browser} bytes (limit 41000)`);
  assert.ok(bytes('claude-review-result')+browser-bytes('claude-review-plan')>8000,'the plan review skips the result-only rules');
  const shared=fs.readFileSync(path.join(root,'.claude/skills/chatgpt/references/review.md'),'utf8');
  for(const heading of ['## 代码评审','## 网页交互的 Playwright MCP 验收','## 检查覆盖（成果评审必填）','## 验证记录（成果评审必填）'])assert.ok(!shared.includes(heading),heading);
  assert.match(shared,/\(review-result\.md\)/);
  for(const name of ['claude-new','claude-plan','claude-revise-plan']){
    assert.ok(linked(name).some(f=>f.endsWith('claude-planning.md')),name);
    assert.ok(!linked(name).some(f=>/(planning|codex-run|execution)\.md$/.test(path.basename(f))&&!f.endsWith('claude-planning.md')),`${name} does not read the Codex planning protocol`);
  }
  for(const name of entries.filter(n=>/^chatgpt-(new|plan|revise-plan|review-plan|implement|fix|resume)$/.test(n)))
    assert.ok(linked(name).some(f=>f.endsWith('codex-run.md')),name);
});
test('repository pins LF line endings so Windows checkouts keep the documents the tests read',()=>{
  const attributes=fs.readFileSync(path.join(root,'.gitattributes'),'utf8');
  assert.match(attributes,/^\* text=auto eol=lf$/m);
});
test('CI runs the whole offline suite on Windows, Linux and macOS',()=>{
  const ci=fs.readFileSync(path.join(root,'.github/workflows/test.yml'),'utf8');
  for(const os of ['windows-latest','ubuntu-latest','macos-latest'])assert.ok(ci.includes(os),os);
  assert.match(ci,/node --test validation\/\*\.test\.mjs/);assert.match(ci,/shell: bash/);
  assert.ok(!/secrets\./.test(ci),'the offline suite needs no secrets');
  // A PR branch runs once (pull_request); push runs only on main, so macOS runners are not queued twice per change.
  assert.match(ci,/push:\n\s+branches: \[main\]\n\s+pull_request:/);
});
test('validation docs lead with the current state and a manual checklist for what tests cannot see',()=>{
  const read=f=>fs.readFileSync(path.join(root,f),'utf8');
  const validation=read('VALIDATION.md'),current=validation.indexOf('## 当前状态'),history=validation.indexOf('# 历史记录');
  assert.ok(current>0&&current<history,'current state comes before the history');
  assert.match(validation.slice(current,history),/\(MANUAL-TEST\.md\)/);
  const manual=read('MANUAL-TEST.md');
  for(const id of ['M1','M2','M3','M4','M5','M6','M7','M8','M9','M10'])assert.ok(manual.includes(`## ${id} `),id);
  for(const text of ['/chatgpt-resume','/claude-review-result','/chatgpt-fix','/claude-new','kit.ok'])assert.ok(manual.includes(text),text);
  assert.match(read('README.md'),/\(MANUAL-TEST\.md\)/);
});
test('descriptions call the executing and reviewing side Codex only; identifiers keep their original names',()=>{
  const banned=new RegExp('Chat'+'GPT'),hits=[];
  const walk=dir=>{for(const e of fs.readdirSync(dir,{withFileTypes:true})){
    if(e.name==='.git'||e.name==='node_modules')continue;const f=path.join(dir,e.name);
    if(e.isDirectory())walk(f);else if(/\.(md|mjs|yml|json)$/.test(e.name))
      fs.readFileSync(f,'utf8').split('\n').forEach((line,i)=>{if(banned.test(line))hits.push(`${path.relative(root,f)}:${i+1}`);});
  }};
  walk(root);assert.deepEqual(hits,[],'mixed naming');
  const readme=fs.readFileSync(path.join(root,'README.md'),'utf8');
  assert.match(readme,/^# Codex × Claude 工作流命令包$/m);assert.match(readme,/命令前缀 `\/chatgpt-`.*沿用原名/);
});
test('each stage ends with the model it actually used, taken from the runner, never guessed',()=>{
  const ref=f=>fs.readFileSync(path.join(root,'.claude/skills/chatgpt/references',f),'utf8');
  assert.match(ref('runner.md'),/模型：Codex <models\.lastRun\.model>/);assert.match(ref('runner.md'),/未报告具体型号，按 Codex 配置/);
  for(const f of ['review.md','claude-planning.md']){assert.match(ref(f),/模型：Claude </,f);assert.match(ref(f),/never guess|不编造/,f);}
  assert.match(ref('status.md'),/`models`/);
  assert.match(fs.readFileSync(path.join(root,'README.zh-CN.md'),'utf8'),/每个阶段结束时显示实际使用的模型/);
});
test('every message to the user is in Chinese, progress notes included, and the shortened output is documented',()=>{
  // A real run sent about a third of its progress notes in English ("Ticket … is open. Now I'll check…").
  const runner=fs.readFileSync(path.join(root,'.claude/skills/chatgpt/references/runner.md'),'utf8');
  assert.match(runner,/Answer in Chinese, including the short progress notes between tool calls/);
  assert.match(runner,/`reviews` 只给评审者、模型、时间和报告路径；扫描规则只在 status、doctor 中给出/);
});
