// What the runner prints for Claude. Saved state and files keep everything; this only avoids flooding the
// tool output, which made callers pipe the command through filters and miss notices.
import fs from 'node:fs';
import path from 'node:path';
const PLANNING=['new','plan','revise-plan','answer'];
const RESULT_LIMIT=6000,REQUIREMENTS_LIMIT=2000,SAMPLE=20,DELIVERY_LIMIT=8000,ITEMS=20,TEXT=300,EVIDENCE=3;
const FIRST=['runState','permissionNotice','reviewNotice','warnings','archiveWarning','archiveWarnings','note'];
const cut=(text,limit,where)=>typeof text==='string'&&text.length>limit?`${text.slice(0,limit)}…（其余 ${text.length-limit} 个字符未显示，见 ${where}）`:text;
const depth=p=>p.split('/').length;
function changes(list){
  const byChange={};for(const c of list)byChange[c.change]=(byChange[c.change]||0)+1;
  return {total:list.length,byChange,sample:[...list].sort((a,b)=>depth(a.path)-depth(b.path)).slice(0,SAMPLE).map(c=>({path:c.path,change:c.change}))};
}
function brief(value){
  if(typeof value==='string')return value.length>TEXT?`${value.slice(0,TEXT)}…（共 ${value.length} 字符）`:value;
  if(Array.isArray(value))return value.slice(0,EVIDENCE).map(brief);
  return value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,brief(v)])):value;
}
// Problems are kept ahead of finished items when not everything fits; the original order is preserved.
function briefList(list){
  const settled=i=>['completed','passed'].includes(list[i]?.status),order=list.map((_,i)=>i);
  const kept=new Set([...order.filter(i=>!settled(i)),...order.filter(settled)].slice(0,ITEMS));
  return list.filter((_,i)=>kept.has(i)).map(brief);
}
function shorten(record,fullRecord){
  const lists=['deliverables','verification','unfinished'].filter(k=>Array.isArray(record[k]));
  const size=[...lists,'changeExplanation'].reduce((sum,k)=>sum+(JSON.stringify(record[k])?.length||0),0);
  if(!fullRecord||size<=DELIVERY_LIMIT)return {};
  return {...Object.fromEntries(lists.map(k=>[k,briefList(record[k])])),changeExplanation:brief(record.changeExplanation),
    shortened:{totals:Object.fromEntries(lists.map(k=>[k,record[k].length])),fullRecord}};
}
function deliveryView({changes:list,...record},taskDir,stateFile){
  const detail=taskDir&&record.runId?path.join(taskDir,`${record.runId}.delivery.json`):null,detailFile=detail&&fs.existsSync(detail)?detail:null;
  // The snapshot and structured-result paths are in detailFile; nothing reads them from the printed result.
  const rest={...record};if(detailFile)for(const key of ['beforeSnapshot','afterSnapshot','structuredResult'])delete rest[key];
  return {...rest,...shorten(rest,detailFile||stateFile),...(Array.isArray(list)?{changesSummary:changes(list)}:{}),...(detailFile?{detailFile}:{})};
}
// Kept from each saved review; hashes, versions and snapshot paths stay in state.json.
const REVIEW_KEYS=['kind','ticket','reviewer','model','at','file'];
const SHOWS_RULES=['status','doctor'];
// Steps that only record answers, a review, a draft or an approval. Their next step reads status when it needs
// the rest; repeating the whole task here was most of what filled Claude's context on a long task.
const SMALL_STEPS=['plan-save','approve','record-answers','review-questions','review-record-answers','review-save','plan-questions','plan-record-answers','plan-cancel'];
const TASK_DETAIL=['delivery','runHistory','snapshotStatus','implementation','requirements','questionHistory','reviewHistory','creation','projectChecks'];
const CONTRACT=['deliverables','allowedChanges','excludedChanges','acceptanceCriteria'];
export function compactView(result,{action}={}){
  if(!result||typeof result!=='object'||Array.isArray(result))return result;
  const out={...result},taskDir=result.paths?.task,stateFile=taskDir?path.join(taskDir,'state.json'):null;
  if(stateFile)out.stateFile=stateFile;
  // These repeated on every call and made a long task fill Claude's context; status shows them in full with --full.
  if(out.reviews&&typeof out.reviews==='object')out.reviews=Object.fromEntries(Object.entries(out.reviews).map(([k,r])=>
    [k,r&&typeof r==='object'?Object.fromEntries(REVIEW_KEYS.filter(f=>r[f]!==undefined).map(f=>[f,r[f]])):r]));
  if(out.snapshotStatus?.rules&&!SHOWS_RULES.includes(action)){const {rules,...rest}=out.snapshotStatus;out.snapshotStatus=rest;}
  if(out.creation&&action!=='new')delete out.creation;
  if(out.lastRun){const {stderrFile,...run}=out.lastRun;out.lastRun=run;} // the approval log stays: it records what Codex was allowed to run
  if(out.delivery)out.delivery=deliveryView(out.delivery,taskDir,stateFile);
  if(out.executionSummary){const {delivery,...summary}=out.executionSummary;out.executionSummary=summary;}
  // executionSummary carries the same contract.
  if(out.plan?.contract&&out.executionSummary?.deliverables){const {contract,...plan}=out.plan;out.plan=plan;}
  if(Array.isArray(out.reviewHistory))out.reviewHistory={count:out.reviewHistory.length,file:result.paths?.reviewQuestions};
  if(Array.isArray(out.questionHistory))out.questionHistory={count:out.questionHistory.length,file:result.paths?.questions};
  if(Array.isArray(out.runHistory))out.runHistory={count:out.runHistory.length,
    recent:out.runHistory.slice(-3).map(({id,action,status,startedAt,finishedAt,model,error})=>({id,action,status,startedAt,finishedAt,model:model||null,...(error?{error}:{})}))};
  if(out.reviewSession?.draft){const {text,...draft}=out.reviewSession.draft;out.reviewSession={...out.reviewSession,draft:{saved:true,characters:text?.length??0,...draft}};}
  if(out.authoring?.draft){const {plan,contract,...draft}=out.authoring.draft;out.authoring={...out.authoring,draft:{saved:true,characters:plan?.length??0,...draft}};}
  if(Array.isArray(out.authoringHistory))out.authoringHistory={count:out.authoringHistory.length};
  if(stateFile)out.requirements=cut(out.requirements,REQUIREMENTS_LIMIT,stateFile);
  const resultFile=result.lastRun?.result;
  if(typeof out.result==='string'&&resultFile){
    if(PLANNING.includes(result.lastRun.action)){delete out.result;out.resultFile=resultFile;}
    else if(out.result.length>RESULT_LIMIT){out.result=cut(out.result,RESULT_LIMIT,resultFile);out.resultFile=resultFile;}
  }
  if(SMALL_STEPS.includes(action)){
    for(const key of TASK_DETAIL)delete out[key];
    if(out.executionSummary)for(const key of CONTRACT)delete out.executionSummary[key];
    if(out.lastRun){const {id,action:step,status,model}=out.lastRun;out.lastRun={id,action:step,status,model:model||null};}
  }
  // Claude shows Codex's findings; the goal is at the top of plan.md, and the run record stays for approvals and leftovers.
  if(action==='codex-review-plan'){
    for(const key of ['delivery','requirements','runHistory','snapshotStatus','implementation'])delete out[key];
    if(out.executionSummary)for(const key of CONTRACT)delete out.executionSummary[key];
  }
  // A plan review checks the plan against the contract and requirements; the last delivery is for result reviews.
  if(action==='review-start'&&result.kind==='plan')delete out.delivery;
  const ordered={};
  for(const key of [...FIRST,...Object.keys(out)])if(out[key]!==undefined)ordered[key]=out[key];
  return ordered;
}
