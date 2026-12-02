// Maintainer tool, not shipped: regenerate .claude/kit-manifest.json after changing kit files.
// Usage: node validation/update-manifest.mjs [version]   (version defaults to the current one)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildManifest,MANIFEST} from '../.claude/scripts/kit-manifest.mjs';
const claudeDir=fileURLToPath(new URL('../.claude/',import.meta.url)),file=path.join(claudeDir,MANIFEST);
const version=process.argv[2]||(fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')).version:null);
if(!version){console.error('首次生成请指定版本号，例如 node validation/update-manifest.mjs 2026-12-02');process.exit(1);}
const manifest=buildManifest(claudeDir,version);
fs.writeFileSync(file,JSON.stringify(manifest,null,1)+'\n');
console.log(`${MANIFEST}: version ${version}, ${Object.keys(manifest.files).length} files`);
