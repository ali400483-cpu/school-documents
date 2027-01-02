import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {driveFolderId,uniqueByHash,fitsImportBatch,validExternalResults,validateAnalysisBatch,MATCH_ENGINE} from '../external-evidence-v6816.mjs';
const code=fs.readFileSync(new URL('../supabase/functions/sd-external-match-v6816-v3/index.ts',import.meta.url),'utf8').replace(/^import[^\n]*\n/,'').split('Deno.serve(')[0]+'\nexport {profile,scoreResult};';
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
 assert.ok(html.includes("sdExternalFoldersEnabled()?entry('المجلدات الخارجية"));
 assert.ok(html.includes("if(!sdExternalFoldersEnabled()||!user||!editable||publicView||school?.id!==schoolId)return;"));
 assert.ok(!html.includes("get('external_evidence_pilot')"),'URL is not an access dependency');
});

test('close is enabled again after opening, completed import, and failed operations', async()=>{
 const source=fs.readFileSync(new URL('../external-evidence-v6816.mjs',import.meta.url),'utf8');
 const workSource=source.match(/async function work\(fn\)\{[^\n]+\}/)?.[0];
 assert.ok(workSource,'actual modal work handler exists');
 const close={disabled:false,isConnected:true},normal={disabled:false,isConnected:true},originallyDisabled={disabled:true,isConnected:true};
 const d={open:true,querySelectorAll:()=>[close,normal,originallyDisabled]};
 const status={textContent:''},bar={},stop={};
 const instantiate=new Function('d','close','status','bar','stop','pause','releaseOCR','let busy=false,stopRequested=false;'+workSource+';return work;');
 const work=instantiate(d,close,status,bar,stop,async()=>{},async()=>{});
 const assertIdle=()=>{assert.equal(close.disabled,false,'close restored');assert.equal(normal.disabled,false);assert.equal(originallyDisabled.disabled,true);};
 await work(async()=>{assert.equal(close.disabled,true,'close is protected during work');assert.equal(normal.disabled,true);});
 assertIdle();
 await work(async()=>{status.textContent='انتهى الاستيراد';});
 assertIdle();
 await work(async()=>{throw Error('synthetic failure');});
 assert.equal(status.textContent,'synthetic failure');
 assertIdle();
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

test('batch caps: 20 files, 100 MiB total and 50 MiB each',()=>{
 const mb=1024*1024;
 assert.equal(fitsImportBatch(19,99*mb,mb),true);assert.equal(fitsImportBatch(20,0,1),false);
 assert.equal(fitsImportBatch(0,60*mb,41*mb),false);assert.equal(fitsImportBatch(0,0,51*mb),false);
 assert.equal(fitsImportBatch(1,50*mb,50*mb),true);
});
test('saved external results never advertise stale or unreadable evidence',()=>{
 const f={id:'f',present:true,index_state:'read',content_sha256:'abc',indexed_at:'now'};
 const a={file_id:'f',content_sha256:'abc',result:{file_id:'f',indexed_at:'now',engine_version:'V68.16-content-features-3',recommended:true}};
 assert.equal(validExternalResults([f],[a]).size,1);
 for(const stale of [{...f,indexed_at:'later'},{...f,present:false},{...f,index_state:'unreadable'},{...f,content_sha256:'new'}])assert.equal(validExternalResults([stale],[a]).size,0);
 assert.equal(validExternalResults([f],[{...a,result:{...a.result,engine_version:'old'}}]).size,0);
});

test('prefer the readable copy of identical content',()=>{
 const rows=[{id:'x',content_sha256:'hash',index_state:'unreadable'},{id:'y',content_sha256:'hash',index_state:'partial'},{id:'z',content_sha256:'hash',index_state:'read'}];
 assert.deepEqual(uniqueByHash(rows).map(f=>f.id),['z']);
});
test('a proposed empty template cannot prove actual practice',()=>{
 const f={...good,pages:[{label:'النص',text:'نموذج فارغ للرخصة المهنية للمعلمين. تقرير نتائج متابعة توقيع المشاركين. سيتم تنفيذ دورة تدريبية للرخصة المهنية.'}]};
 const p=profile(e,f,1);assert.ok(p.evidence);assert.equal(scoreResult(f,p,model).dimensions.practice,0);
});
test('a cited unrelated page cannot prove practice and invalid ordinals never produce scores',()=>{
 const f={...good,pages:[{label:'صفحة 1',text:'الرخصة المهنية للمعلمين، مراجع ومواد تدريبية وتخصيص وقت.'},{label:'صفحة 2',text:'تم تنفيذ برنامج التطوع وخدمة المجتمع.'}]};
 const p=profile(e,f,1);assert.ok(p.evidence);assert.equal(scoreResult(f,p,model).dimensions.practice,0);
 assert.equal(scoreResult(f,p,{...model,locations:[2]}).score,null);
});
test('examples must be grounded in cited pages',()=>{
 const f={...good,pages:[{label:'النص',text:'الرخصة المهنية للمعلمين.'}]};
 const p=profile(e,f,1);assert.ok(p.evidence);assert.equal(scoreResult(f,p,model).dimensions.examples,0);
});
test('deployment and file fingerprint gate rejects stale, incomplete or mixed batches',()=>{
 const batch=[{id:'a',indexed_at:'now'},{id:'b',indexed_at:'now'}];
 const correct={success:true,version:MATCH_ENGINE,results:batch.map(f=>({file_id:f.id,indexed_at:f.indexed_at,engine_version:MATCH_ENGINE}))};
 assert.equal(validateAnalysisBatch(batch,correct).length,2);
 for(const invalid of [{...correct,version:'old'},{...correct,results:correct.results.slice(1)},{...correct,results:[correct.results[0],correct.results[0]]},{...correct,results:[correct.results[0],{...correct.results[1],file_id:'other'}]},{...correct,results:[correct.results[0],{...correct.results[1],indexed_at:'later'}]}]){
  assert.throws(()=>validateAnalysisBatch(batch,invalid));
 }
});
