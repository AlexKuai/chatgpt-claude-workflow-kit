import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildManifest,checkKit,MANIFEST} from '../.claude/scripts/kit-manifest.mjs';
import {kit} from './kit-fixture.mjs';
const claudeDir=fileURLToPath(new URL('../.claude/',import.meta.url));
const copyKit=t=>{
  const dir=fs.mkdtempSync(path.join(process.env.CHATGPT_TEST_TMP||os.tmpdir(),'kit-manifest-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const target=path.join(dir,'.claude');for(const part of ['scripts','skills',MANIFEST])fs.cpSync(path.join(claudeDir,part),path.join(target,part),{recursive:true});
  return target;
};
test('the committed manifest matches the kit files (run node validation/update-manifest.mjs after changing them)',()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(claudeDir,MANIFEST),'utf8'));
  assert.match(manifest.version,/^\d{4}-\d{2}-\d{2}/);
  assert.deepEqual(manifest,buildManifest(claudeDir,manifest.version));
  const result=checkKit(claudeDir);assert.equal(result.ok,true);assert.deepEqual([result.missing,result.changed,result.extra],[[],[],[]]);
});
test('a partial or mixed upgrade is reported; line endings, leftovers and the project skills are not failures',t=>{
  const dir=copyKit(t);
  const runner='scripts/chatgpt-workflow.mjs',ref='skills/chatgpt/references/runner.md';
  fs.writeFileSync(path.join(dir,ref),fs.readFileSync(path.join(dir,ref),'utf8').replace(/\r?\n/g,'\r\n'));
  fs.writeFileSync(path.join(dir,'skills/chatgpt/references/workflow.md'),'old version leftover');
  fs.mkdirSync(path.join(dir,'skills/my-own-skill'));fs.writeFileSync(path.join(dir,'skills/my-own-skill/SKILL.md'),'project skill');
  let r=checkKit(dir);assert.equal(r.ok,true);assert.deepEqual(r.extra,['skills/chatgpt/references/workflow.md']);assert.ok(r.extraNote);
  fs.appendFileSync(path.join(dir,runner),'\n// older copy');fs.rmSync(path.join(dir,'skills/claude-new'),{recursive:true});
  r=checkKit(dir);assert.equal(r.ok,false);assert.deepEqual(r.changed,[runner]);assert.deepEqual(r.missing,['skills/claude-new/SKILL.md']);assert.match(r.note,/完整复制/);
  fs.writeFileSync(path.join(dir,MANIFEST),'{');assert.equal(checkKit(dir).ok,false);
  fs.rmSync(path.join(dir,MANIFEST));assert.equal(checkKit(dir).ok,null);
});
test('doctor reports the kit check without failing on it',async t=>{
  // `node --version` stands in for `codex --version`; doctor calls nothing else.
  const p=kit(t,{config:{codexCommand:[process.execPath]}});
  let r=await p.call({action:'doctor'});assert.equal(r.kit.ok,null);assert.match(r.codex,/^v\d+/);
  for(const part of ['skills',MANIFEST])fs.cpSync(path.join(claudeDir,part),path.join(p.root,'.claude',part),{recursive:true});
  r=await p.call({action:'doctor'});assert.equal(r.kit.ok,true);assert.equal(r.kit.version,JSON.parse(fs.readFileSync(path.join(claudeDir,MANIFEST),'utf8')).version);
  fs.appendFileSync(path.join(p.root,'.claude/scripts/output-view.mjs'),'\n');
  r=await p.call({action:'doctor'});assert.equal(r.kit.ok,false);assert.deepEqual(r.kit.changed,['scripts/output-view.mjs']);
  // A partial upgrade without the checker itself must still run doctor and report it.
  fs.rmSync(path.join(p.root,'.claude/scripts/kit-manifest.mjs'));
  r=await p.call({action:'doctor'});assert.equal(r.kit.ok,false);assert.match(r.kit.error,/kit-manifest/);assert.match(r.kit.note,/完整复制/);
});
