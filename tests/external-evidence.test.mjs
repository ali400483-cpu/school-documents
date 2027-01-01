import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {driveFolderId,uniqueByHash,analyzeEvidenceBatches,MATCH_ENGINE_VERSION} from '../external-evidence-v6816.mjs';
const code=fs.readFileSync(new URL('../supabase/functions/sd-external-match-v6816/index.ts',import.meta.url),'utf8').replace(/^import[^\n]*\n/,'').split('Deno.serve(')[0]+'\nexport {profile,scoreResult};';
const {profile,scoreResult}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const e={title:'تدعم المدرسة حصول المعلمين على الرخصة المهنية',details:'توفير مواد تدريبية للرخصة المهنية للمعلمين وتخصيص وقت ودورات تدريبية ونتائج متابعة'};
const good={id:'b',index_state:'read',pages:[{label:'صفحة 2',text:'تم تنفيذ دورة تدريبية للرخصة المهنية للمعلمين. مواد تدريبية للرخصة المهنية، تخصيص وقت، متابعة نتائج وتوقيع المشاركين.'}]};
const model={kind:'direct',dimensions:{indicator:30,details:30,examples:20,practice:10,validity:10},reason:'صلة الرخصة المهنية وتدريب المعلمين',locations:[1],missing:[]};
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


test('prefer readable copy when identical content exists in different folders',()=>{
 const records=[{id:'unread',content_sha256:'a',index_state:'unreadable'},{id:'partial',content_sha256:'a',index_state:'partial'},{id:'read',content_sha256:'a',index_state:'read'}];
 assert.deepEqual(uniqueByHash(records).map(x=>x.id),['read']);
});
test('an empty proposed template cannot prove execution even with generic report words',()=>{
 const f={...good,pages:[{label:'النص',text:'نموذج فارغ للرخصة المهنية للمعلمين. تقرير نتائج متابعة توقيع المشاركين. سيتم تنفيذ دورة تدريبية للرخصة المهنية.'}]};
 const p=profile(e,f,1);assert.ok(p.evidence);assert.equal(p.practice,false);
 assert.equal(scoreResult(f,p,model).dimensions.practice,0);
});
test('execution on an irrelevant page cannot support the criterion',()=>{
 const f={...good,pages:[{label:'صفحة 1',text:'الرخصة المهنية للمعلمين، مراجع ومواد تدريبية وتخصيص وقت.'},{label:'صفحة 2',text:'تم تنفيذ برنامج التطوع وخدمة المجتمع.'}]};
 const p=profile(e,f,1);assert.ok(p.evidence);
 assert.equal(scoreResult(f,p,{...model,locations:[1]}).dimensions.practice,0);
 assert.equal(scoreResult(f,p,{...model,locations:[2]}).score,null);
});
test('example points require a cited action from the official details',()=>{
 const f={...good,pages:[{label:'النص',text:'الرخصة المهنية للمعلمين.'}]};
 const p=profile(e,f,1);assert.ok(p.evidence);
 const r=scoreResult(f,p,model);assert.equal(r.dimensions.examples,0);
 assert.ok(r.missing.some(m=>m.includes('أمثلة/إجراءات')));
});
test('only actual cited ordinals can produce a score',()=>{
 const r=scoreResult(good,profile(e,good,1),{...model,locations:[999]});
 assert.equal(r.score,null);assert.equal(r.recommended,false);
});
const batchRows=Array.from({length:32},(_,i)=>({id:'file-'+i}));
const response=ids=>({success:true,version:MATCH_ENGINE_VERSION,results:ids.map(file_id=>({file_id,engine_version:MATCH_ENGINE_VERSION,recommended:true}))});
test('all folders analyzed in bounded batches with no silent omission',async()=>{
 const sizes=[],progress=[];const r=await analyzeEvidenceBatches(batchRows,async ids=>{sizes.push(ids.length);return response(ids)},done=>progress.push(done));
 assert.deepEqual(sizes,[15,15,2]);assert.deepEqual(progress,[15,30,32]);assert.equal(r.results.size,32);assert.equal(r.error,null);
});
test('partial failure retains the already completed results, not the failed batch',async()=>{
 let call=0;const r=await analyzeEvidenceBatches(batchRows,async ids=>{if(++call===2)throw Error('network');return response(ids)});
 assert.equal(r.done,15);assert.equal(r.results.size,15);assert.equal(r.total,32);assert.equal(r.error,'network');
});
test('reject stale deployment and incomplete or cross-batch responses',async()=>{
 for(const wrong of [ids=>({...response(ids),version:'old'}),ids=>({...response(ids),results:response(ids).results.slice(1)}),ids=>({...response(ids),results:response(ids).results.map((r,i)=>i===0?{...r,file_id:'other-school'}:r)})]){
  const r=await analyzeEvidenceBatches(batchRows,async ids=>wrong(ids));assert.equal(r.done,0);assert.equal(r.results.size,0);assert.ok(r.error);
 }
});

test('deployed supporting-evidence classification is preserved distinctly from direct proof',()=>{
 const f={...good,pages:[{label:'النص',text:'الرخصة المهنية للمعلمين: توفير مواد تدريبية للرخصة المهنية للمعلمين وتخصيص وقت ودورات تدريبية ونتائج متابعة.'}]};
 const p=profile(e,f,1);assert.ok(p.referenceSupport);
 const r=scoreResult(f,p,{...model,kind:'supporting',dimensions:{indicator:23,details:25,examples:16,practice:10,validity:5}});
 assert.equal(r.supporting,true);assert.equal(r.recommended,false);assert.equal(r.dimensions.practice,0);
 assert.equal(scoreResult(f,p,{...model,kind:'unsuitable'}).recommended,false);
});
test('re-indexing invalidates cached assessments in the deployed handler',()=>{
 const handler=fs.readFileSync(new URL('../supabase/functions/sd-external-match-v6816/index.ts',import.meta.url),'utf8');
 assert.ok(handler.includes('saved.result?.indexed_at===f.indexed_at'));
 assert.ok(handler.includes('result:{...r,indexed_at:f.indexed_at}'));
});
