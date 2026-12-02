// Integrity of the installed kit: compares .claude/scripts and the kit's own skill folders
// with kit-manifest.json, so /chatgpt-doctor can spot a partial or mixed-version upgrade.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const MANIFEST='kit-manifest.json';
// Text is hashed with LF line endings, so a CRLF checkout of the same version still matches.
const normalized=bytes=>bytes.includes(0)?bytes:Buffer.from(bytes.toString('utf8').replace(/\r\n/g,'\n'),'utf8');
export const fileHash=file=>crypto.createHash('sha256').update(normalized(fs.readFileSync(file))).digest('hex');
const walk=(dir,base,out=[])=>{
  if(!fs.existsSync(dir))return out;
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const file=path.join(dir,entry.name);
    if(entry.isDirectory())walk(file,base,out);else if(entry.isFile())out.push(path.relative(base,file).split(path.sep).join('/'));
  }
  return out;
};
// The folders a manifest owns: scripts/ and each listed skill folder; a project's own skills are never examined.
const ownedFolder=rel=>rel.startsWith('skills/')?rel.split('/').slice(0,2).join('/'):rel.split('/')[0];

export function buildManifest(claudeDir,version){
  const files={};
  for(const rel of [...walk(path.join(claudeDir,'scripts'),claudeDir),...walk(path.join(claudeDir,'skills'),claudeDir)].sort())files[rel]=fileHash(path.join(claudeDir,rel));
  return {version,files};
}

export function checkKit(claudeDir){
  const file=path.join(claudeDir,MANIFEST);
  if(!fs.existsSync(file))return {ok:null,note:'未找到 kit-manifest.json：可能是没有清单的旧版本，无法核对本包文件是否完整。'};
  let manifest;
  try{manifest=JSON.parse(fs.readFileSync(file,'utf8'));if(!manifest||typeof manifest.files!=='object')throw Error('files missing');}
  catch(e){return {ok:false,error:`kit-manifest.json 无法解析：${e.message}`};}
  const listed=Object.keys(manifest.files),missing=[],changed=[];
  for(const rel of listed){
    const target=path.join(claudeDir,rel);
    if(!fs.existsSync(target))missing.push(rel);else if(fileHash(target)!==manifest.files[rel])changed.push(rel);
  }
  const known=new Set(listed),extra=[...new Set(listed.map(ownedFolder))].flatMap(folder=>walk(path.join(claudeDir,folder),claudeDir)).filter(rel=>!known.has(rel)).sort();
  const ok=!missing.length&&!changed.length;
  return {version:manifest.version??null,ok,checked:listed.length,missing,changed,extra,
    ...(ok?{}:{note:'本包文件不完整或版本混杂：请在没有运行中的任务时，按 README 完整复制本包的 .claude/scripts 和 .claude/skills。'}),
    ...(extra.length?{extraNote:'本包目录中有清单以外的文件（例如旧版遗留），不影响 ok；确认不再需要后可删除。'}:{})};
}
