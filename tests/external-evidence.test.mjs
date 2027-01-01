import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {driveFolderId,uniqueByHash,nominationFiles,validExternalResults,analyzeExternalBatches} from '../external-evidence-v6816.mjs';
const code=fs.readFileSync(new URL('../supabase/functions/sd-external-match-v6816/index.ts',import.meta.url),'utf8').replace(/^import[^\n]*\n/,'').split('Deno.serve(')[0]+'\nexport {profile,scoreResult};';
const {profile,scoreResult}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const e={title:'تدعم المدرسة حصول المعلمين على الرخصة المهنية',details:'توفير مواد تدريبية للرخصة المهنية للمعلمين وتخصيص وقت ودورات تدريبية ونتائج متابعة'};
const good={id:'b',index_state:'read',pages:[{label:'صفحة 2',text:'تم تنفيذ دورة تدريبية للرخصة المهنية للمعلمين. مواد تدريبية للرخصة المهنية، تخصيص وقت، متابعة نتائج وتوقيع المشاركين.'}]};
const model={kind:"direct",dimensions:{indicator:30,details:30,examples:20,practice:10,validity:10},reason:'صلة الرخصة المهنية وتدريب المعلمين',locations:[1],missing:[]};
test('Drive URL allowlist',()=>{assert.equal(driveFolderId('https://drive.google.com/drive/folders/abcde1234567890?usp=sharing'),'abcde1234567890');assert.equal(driveFolderId('https://drive.google.com.evil.example/drive/folders/abcde1234567890'),null);assert.equal(driveFolderId('https://drive.google.com/drive/folders/a'),null);assert.equal(driveFolderId('http://drive.google.com/drive/folders/abcde1234567890'),null);});
test('deduplicate across folders by actual file hash',()=>assert.equal(uniqueByHash([{content_sha256:'a'},{content_sha256:'b'},{content_sha256:'a'}]).length,2));
test('reject unrelated document content despite topic of indicator',()=>assert.ok(profile(e,{...good,pages:[{label:'صفحة 1',text:'تم تنفيذ تدريب الطلاب لاختبارات نافس وتحليل نتائج الطلاب'}]},1).rejected));
test('match content and verify actual locations plus validity cap',()=>{const p=profile(e,good,1);assert.ok(p.evidence);const r=scoreResult(good,p,model);assert.equal(r.recommended,true);assert.equal(r.score,95);assert.deepEqual(r.locations,['صفحة 2']);});
test('partial read capped; unreadable excluded',()=>{const f={...good,index_state:'partial'};assert.equal(scoreResult(f,profile(e,f,1),model).score,74);assert.equal(profile(e,{index_state:'unreadable',pages:[]},1),null);});
test('invalid model response never becomes score',()=>{const r=scoreResult(good,profile(e,good,1),{...model,dimensions:{...model.dimensions,indicator:99}});assert.equal(r.score,null);assert.equal(r.recommended,false);});

test('External folders stay visible on the normal URL for authorized school administration only',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const m=html.match(/function sdExternalFoldersEnabled\(\)\{([^\n]+)\}/);
 assert.ok(m,'persistent folder access function exists');
 const flag=new Function('user','editable','publicView','school','location',m[1]);
 const user={id:'admin'}, ibn={id:'school-1',slug:'ibn-rushd-jazan'}, qodrat={id:'school-2',slug:'qodrat-national'}, future={id:'school-3',slug:'future-school'};
 for(const school of [ibn,qodrat,future])for(const search of ['', '?utm_source=chatgpt.com','?external_evidence_pilot=0','?external_evidence_pilot=1']) assert.equal(flag(user,true,false,school,{search}),true,school.slug+' '+search);
 for(const search of ['', '?external_evidence_pilot=1']) {
  assert.equal(flag(null,true,false,ibn,{search}),false);
  assert.equal(flag({...user,is_anonymous:true},true,false,ibn,{search}),false);
  assert.equal(flag(user,false,false,ibn,{search}),false);
  assert.equal(flag(user,true,true,ibn,{search}),false);
  assert.equal(flag(user,true,false,null,{search}),false);
  assert.equal(flag(user,true,false,{slug:'missing-id'},{search}),false);
 }
 assert.ok(html.includes("if(editable&&sdExternalFoldersEnabled())btn(tools,'إدارة المجلدات الخارجية"));
 assert.ok(html.includes("if(sdExternalFoldersEnabled())entry('المجلدات الخارجية"));
 assert.ok(html.includes("if(!sdExternalFoldersEnabled()||!user||!editable||publicView||school?.id!==schoolId)return;"));
 assert.ok(!html.includes("get('external_evidence_pilot')"),'URL is not an access dependency');
});
test('supporting evidence requires same-page match to a public reference example and valid location',()=>{
 const e={title:'تنفذ المدرسة برامج وأنشطة توعوية للتعريف بدور الأسرة في دعم تعلم أبنائها',details:'تنظيم لقاءات توعوية دورية لأولياء الأمور، إعداد أدلة إرشادية مبسطة لأولياء الأمور، تدريب أولياء الأمور على أساليب التعامل مع صعوبات التعلم والمشكلات السلوكية'};
 const file={id:'support',index_state:'partial',pages:[{label:'صفحة 4',text:'دليل لأولياء الأمور. إعداد أدلة إرشادية مبسطة لأولياء الأمور. دور الأسرة في دعم تعلم أبنائها. لقاءات توعوية دورية لأولياء الأمور.'}]};
 const p=profile(e,file,1);assert.ok(p.evidence);assert.ok(p.referenceSupport);
 const m={kind:'supporting',dimensions:{indicator:23,details:22,examples:10,practice:0,validity:3},reason:'مواد توعوية ذات صلة؛ تحتاج إثبات التنفيذ',locations:[1],missing:['توثيق التنفيذ']};
 const r=scoreResult(file,p,m);assert.equal(r.recommended,false);assert.equal(r.supporting,true);assert.equal(r.score,55);
 assert.equal(scoreResult(file,p,{...m,locations:[99]}).supporting,false);
 assert.equal(scoreResult(file,p,{...m,kind:'unsuitable'}).supporting,false);
 assert.equal(scoreResult(file,{...p,referenceSupport:false},m).supporting,false);
 assert.equal(scoreResult(file,p,{...m,dimensions:{...m.dimensions,indicator:3}}).supporting,false);
});
test('private raw content never leaves the feature extractor; examples are public criterion terms only',()=>{
 const file={...good,pages:[{label:'صفحة 2',text:good.pages[0].text+' PERSON_SECRET_12345 اسم خاص 999999999999'}]};
 const p=profile(e,file,1),payload=JSON.stringify(p.evidence);
 assert.ok(p.evidence);assert.ok(!payload.includes('PERSON_SECRET'));assert.ok(!payload.includes('999999999999'));
});


test('matching title never overrides unrelated actual file content',()=>{
 const f={...good,file_name:e.title+'.pdf',pages:[{label:'صفحة 1',text:'تم تنفيذ تدريب الطلاب لاختبارات نافس وتحليل نتائج الطلاب'}]};
 assert.ok(profile(e,f,1).rejected);
});
test('a proposed plan cannot be a direct proof of implementation',()=>{
 const f={...good,pages:[{label:'صفحة 1',text:'سيتم تدريب المعلمين للرخصة المهنية وتوفير مواد تدريبية وتخصيص وقت ودورات تدريبية. خطة مقترحة.'}]};
 const p=profile(e,f,1);assert.ok(p.evidence);assert.equal(p.practice,false);assert.equal(scoreResult(f,p,model).recommended,false);
});
const engine='V68.16-content-features-3';
const file=(i,folder='a',extra={})=>({id:'f'+i,folder_id:folder,content_sha256:'h'+i,index_state:'read',present:true,indexed_at:'time',...extra});
const match=f=>({file_id:f.id,engine_version:engine,indexed_at:f.indexed_at,content_sha256:f.content_sha256,score:f.id==='f121'?99:50,recommended:f.id==='f121',supporting:false});
function mock(files,{failAt=0,incompleteAt=0}={}){
 const cache=[],calls=[];let n=0;
 const db={from:()=>{const q={select:()=>q,eq:(k,v)=>{q.filters.push(a=>a[k]===v);return q;},filters:[],order:()=>q,range:(a,b)=>Promise.resolve({data:cache.filter(x=>q.filters.every(f=>f(x))).slice(a,b+1)})};return q;},functions:{invoke:async(name,{body})=>{
  calls.push(body);n++;
  if(n===failAt)return {error:{message:'synthetic error'}};
  const b=body.file_ids.map(id=>files.find(f=>f.id===id)),results=b.map(match);
  if(n===incompleteAt)return {data:{success:true,version:engine,results:results.slice(0,-1)}};
  const criterion_hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(e.title+'\n'+e.details))).toString('hex');
  for(const [i,r] of results.entries())cache.push({file_id:r.file_id,content_sha256:b[i].content_sha256,school_id:body.school_id,element_id:body.element_id,criterion_hash,engine_version:engine,result:r});
  return {data:{success:true,version:engine,results}};
 }}};
 return {db,calls,cache};
}
const fixture=()=>Array.from({length:122},(_,i)=>file(i,i<70?'a':i<110?'b':'c'));
const args=(db,files,extra={})=>({db,files,schoolId:'s1',element:{...e,id:'e1'},...extra});
test('all 122 unique files from three folders, including last folder, analyzed in bounded batches',async()=>{
 const files=fixture();files.push(file(200,'b',{content_sha256:'h0'}),file(201,'c',{index_state:'unreadable'}));
 const {db,calls}=mock(files);
 const r=await analyzeExternalBatches(args(db,files));
 assert.equal(r.total,122);assert.equal(r.remaining,0);assert.equal(r.results.size,122);assert.equal(calls.length,9);
 assert.ok(calls.every(c=>c.file_ids.length<=15&&c.school_id==='s1'&&c.element_id==='e1'));
 assert.equal(new Set(calls.flatMap(c=>c.file_ids)).size,122);assert.equal(r.results.get('f121').score,99);
 const second=await analyzeExternalBatches(args(db,files));assert.equal(second.results.size,122);assert.equal(calls.length,9);
});
test('safe stop and resume only remaining files; exclude already linked and unreadable copies',async()=>{
 const files=fixture();files.push(file(220,'c',{content_sha256:'h1',index_state:'unreadable'}));const {db,calls}=mock(files);let stop=false;
 const r=await analyzeExternalBatches(args(db,files,{attached:new Set(['h0']),onProgress:done=>{if(done>=15)stop=true},shouldStop:()=>stop}));
 assert.equal(r.results.size,15);assert.equal(r.remaining,106);assert.equal(calls.length,1);assert.ok(!calls[0].file_ids.includes('f0'));
 const second=await analyzeExternalBatches(args(db,files,{attached:new Set(['h0'])}));assert.equal(second.remaining,0);assert.equal(new Set(calls.flatMap(c=>c.file_ids)).size,121);
 assert.equal(nominationFiles([file(1,'a',{index_state:'unreadable'}),file(2,'b',{content_sha256:'h1'})])[0].id,'f2');
});
test('failed or incomplete batch never reported as completed; resume persisted successful batches',async()=>{
 for(const opt of [{failAt:2},{incompleteAt:2}]){
  const files=fixture(),{db,calls}=mock(files,opt);
  const r=await analyzeExternalBatches(args(db,files));assert.equal(r.results.size,15);assert.equal(r.remaining,107);assert.ok(r.error);
  const retry=await analyzeExternalBatches(args(db,files));assert.equal(retry.remaining,0);assert.deepEqual(calls[2].file_ids,calls[1].file_ids);
 }
});
test('changed criterion/changed file index invalidates persisted candidate',async()=>{
 const files=fixture().slice(0,2),{db,calls,cache}=mock(files);
 await analyzeExternalBatches(args(db,files));
 assert.equal(validExternalResults(files,cache).size,2);
 assert.equal(validExternalResults([{...files[0],indexed_at:'new'},files[1]],cache).size,1);
 assert.equal(validExternalResults([{...files[0],content_sha256:'new'},files[1]],cache).size,1);
 const r=await analyzeExternalBatches(args(db,files,{element:{...e,id:'e2'}}));assert.equal(r.remaining,0);assert.equal(calls.length,2);
});

const {classifyEvidenceGap,GAP_SOURCES,readExternalGapCoverage}=await import('../external-evidence-v6816.mjs');
test('gap requires every source reviewed: unavailability or missing review never equals absence',()=>{
 const all=Object.fromEntries(GAP_SOURCES.map(k=>[k,'none']));
 assert.equal(classifyEvidenceGap(all),'reviewed_gap');
 for(const key of GAP_SOURCES){
  assert.equal(classifyEvidenceGap({...all,[key]:'review'}),'unverified_gap');
  assert.equal(classifyEvidenceGap({...all,[key]:'unavailable'}),'unverified_gap');
  assert.equal(classifyEvidenceGap({...all,[key]:'found'}),'found');
 }
 assert.equal(classifyEvidenceGap({}),'unverified_gap');
});
test('coverage: only fully synchronized, read and analyzed folders can automatically show no candidate',async()=>{
 const files=[{...file(1,'a'),school_id:'s1'}],assessment={school_id:'s1',element_id:'e1',file_id:'f1',content_sha256:'h1',engine_version:engine,result:{...match(files[0]),recommended:false}};
 assessment.criterion_hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(e.title+'\n'+e.details))).toString('hex');
 const folders=[{id:'a',school_id:'s1',archived:false,last_sync_at:'time'},{id:'b',school_id:'other',archived:false,last_sync_at:'time'}];
 const tables={sd_external_folders:folders,sd_external_files:files,sd_external_assessments:[assessment]};
 const db={from:t=>{const q={select:()=>q,filters:[],eq:(k,v)=>{q.filters.push(x=>x[k]===v);return q;},order:()=>q,range:(a,b)=>Promise.resolve({data:tables[t].filter(x=>q.filters.every(f=>f(x))).slice(a,b+1)})};return q;}};
 const options={db,schoolId:'s1',element:{...e,id:'e1'}};
 let r=await readExternalGapCoverage(options);assert.equal(r.complete,true);assert.equal(r.candidates,0);assert.equal(r.folders,1);
 assessment.result.recommended=true;r=await readExternalGapCoverage(options);assert.equal(r.candidates,1);
 files[0].index_state='partial';r=await readExternalGapCoverage(options);assert.equal(r.complete,false);
 files[0].index_state='read';folders[0].last_sync_at=null;r=await readExternalGapCoverage(options);assert.equal(r.complete,false);
 folders[0].last_sync_at='time';files[0].indexed_at='new';r=await readExternalGapCoverage(options);assert.equal(r.pending,1);assert.equal(r.complete,false);
});
const gapEdge=fs.readFileSync(new URL('../supabase/functions/sd-evidence-gap-v71/index.ts',import.meta.url),'utf8').replace(/^import[^\n]*\n/,'').split('Deno.serve(')[0];
const {createGapHandler,validateProposal}=await import('data:text/javascript;base64,'+Buffer.from(gapEdge).toString('base64'));
const sid='00000000-0000-0000-0000-000000000001',eid='00000000-0000-0000-0000-000000000002',otherSid='00000000-0000-0000-0000-000000000003';
const validProposal={title:'تقرير تنفيذ برنامج تطوعي',reason:'يوثق تنفيذ البرنامج ونتائجه وفق أمثلة المؤشر',practice:['تنفيذ البرنامج وتوثيق النتائج الفعلية'],documents:['محضر تنفيذ'],responsible:'مسؤول النشاط',fields:['المشاركون','النتائج الفعلية']};
function gapMock({allowed=true,anonymous=false,found=true,details=e.details,proposal=validProposal}={}){
 const calls=[],db={auth:{getUser:async()=>({data:{user:{id:'synthetic',is_anonymous:anonymous}}})},rpc:async(n,p)=>{calls.push(['rpc',n,p]);return {data:allowed&&p.p_school_id===sid}},from:t=>{calls.push(['table',t]);const q={filters:{},select:cols=>{calls.push(['select',cols]);return q},eq(k,v){q.filters[k]=v;return q},maybeSingle:async()=>({data:found&&q.filters.school_id===sid&&q.filters.id===eid&&q.filters.is_active===true?{id:eid,title:e.title,details}:null})};return q;}};
 const handler=createGapHandler({client:()=>db,env:()=> 'test-key',request:async(url,opt)=>{calls.push(['model',JSON.parse(opt.body)]);return Response.json({choices:[{message:{content:JSON.stringify(proposal)}}]});}});
 return {handler,calls};
}
const gapRequest=(s=sid,element=eid,auth=true)=>new Request('https://fixture.test',{method:'POST',headers:auth?{Authorization:'Bearer synthetic-token','Content-Type':'application/json'}:{'Content-Type':'application/json'},body:JSON.stringify({school_id:s,element_id:element,title:'FORGED_INDICATOR',details:'PRIVATE_DATA_SHOULD_NOT_LEAVE'})});
test('gap proposal reads authorized official criterion only and returns draft without any evidence writes',async()=>{
 const {handler,calls}=gapMock();
 const r=await handler(gapRequest()),data=await r.json();assert.equal(r.status,200);assert.equal(data.draft_only,true);assert.equal(data.basis,'official_criterion');assert.equal(data.school_id,sid);assert.equal(data.element_id,eid);
 const model=calls.find(x=>x[0]==='model')[1];assert.deepEqual(JSON.parse(model.messages[1].content),{criterion:{title:e.title,details:e.details}});
 assert.ok(!JSON.stringify(model).includes(sid));assert.ok(!JSON.stringify(model).includes('PRIVATE_DATA'));assert.equal(data.proposal.title,validProposal.title);
 assert.deepEqual(calls.filter(x=>x[0]==='table'),[['table','sd_elements']]);
});
test('reject anonymous and cross-school calls before model access; invalid and missing references fail closed',async()=>{
 for(const [opts,req,status] of [[{},gapRequest(sid,eid,false),401],[{anonymous:true},gapRequest(),401],[{},gapRequest(otherSid),403],[{allowed:false},gapRequest(),403],[{found:false},gapRequest(),403],[{details:''},gapRequest(),422],[{},gapRequest('bad'),400]]){
  const {handler,calls}=gapMock(opts);const r=await handler(req);assert.equal(r.status,status);assert.ok(!calls.some(x=>x[0]==='model'));
 }
});
test('invalid generated proposal is not returned as a completed draft',async()=>{
 assert.equal(validateProposal({...validProposal,documents:[]}),null);
 assert.equal(validateProposal({...validProposal,fields:['x'.repeat(101)]}),null);
 const {handler}=gapMock({proposal:{title:'incomplete'}});const r=await handler(gapRequest());assert.equal(r.status,502);
});
test('proposal action is scoped to the authorized school in the all-source dialog',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');assert.match(html,/إعداد مقترح شاهد/);assert.match(html,/sdExternalFoldersEnabled\(\)&&school\?\.id===schoolId&&sdActiveEvidenceHub\(e,schoolId\)/);assert.match(html,/openEvidenceGapProposal\(\{db,schoolId,element:e,canUse/);
});
