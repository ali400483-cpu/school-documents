import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {RUBRIC,checkInput,containsLikelyPrivateIdentifiers,omitPlanRatings,evaluateReview} from '../supabase/functions/sd-evidence-quality-v6816/rubric.mjs';
const school='11111111-1111-1111-1111-111111111111',other='22222222-2222-2222-2222-222222222222',element='33333333-3333-3333-3333-333333333333',source='44444444-4444-4444-4444-444444444444';
const excerpt='نفذت المدرسة ورشة تطوير مهني للفريق، ثم تابعت النتائج في تقرير موثق بتاريخ 12 ديسمبر.';
let handler,mode={},apiCalls=0,lastModelBody;
const db={
 auth:{getUser:async()=>mode.badAuth?{error:true}:{data:{user:{id:'u'}}}},
 rpc:async(name,args)=>name==='sd_can_manage_school'?{data:!mode.denied&&args.p_school_id===school}:name==='sd_plan_bridge_load_v65'&&mode.plan?{data:{allowed:true,sources:[{kind:'plan_reference',source_key:'plan-test',program_status:'100%',program_rating:'ممتاز',evaluation:'سر لا يجب إرساله'}]}}:{data:{allowed:false,can_approve:false}},
 from(table){const filters={};return{select(){return this},eq(k,v){filters[k]=v;return this},async maybeSingle(){
  if(table==='sd_elements')return{data:!mode.missingElement&&filters.school_id===school&&filters.id===element?{id:element,title:'التطوير المهني',details:mode.noReference?'':'ورش موثقة ومتابعة النتائج',standard_id:'standard'}:null};
  if(table==='sd_standards')return{data:filters.school_id===school?{title:'التعليم والتعلم'}:null};
  if(table==='sd_evidence')return{data:!mode.otherSource&&filters.school_id===school&&filters.element_id===element&&filters.id===source?{id:source,url:mode.folder?'https://drive.google.com/drive/folders/test':null}:null};
  return{data:null};
 }};}
};
globalThis.Deno={env:{get:()=> 'test'},serve:fn=>handler=fn};
globalThis.__mockClient=()=>db;
globalThis.__rubric={RUBRIC,checkInput,containsLikelyPrivateIdentifiers,omitPlanRatings,evaluateReview};
globalThis.fetch=async(_url,options)=>{
 apiCalls++;lastModelBody=JSON.parse(options.body);
 const dimensions=RUBRIC.map(d=>({id:d.id,points:d.max,reason:'توجد قرينة في النص',quote:mode.invalidQuote?'نص مخترع غير موجود':'نفذت المدرسة ورشة تطوير مهني'}));
 return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({evidence_basis:mode.ratingOnly?'plan_rating_only':'independent_evidence',dimensions,summary:'تقييم تجريبي',missing:[]})}}]}));
};
let src=await fs.readFile(new URL('../supabase/functions/sd-evidence-quality-v6816/index.ts',import.meta.url),'utf8');
src=src.replace(/^import .*?;\n/gm,'');
await import('data:text/javascript;base64,'+Buffer.from('const createClient=globalThis.__mockClient;const {RUBRIC,checkInput,containsLikelyPrivateIdentifiers,omitPlanRatings,evaluateReview}=globalThis.__rubric;\n'+src).toString('base64'));
const body={school_id:school,element_id:element,source_kind:'linked_manual',source_key:source,excerpt,confirm_redacted_excerpt:true};
async function req(over={},auth='Bearer test'){return handler(new Request('https://example.test',{method:'POST',headers:auth?{Authorization:auth,'Content-Type':'application/json'}:{'Content-Type':'application/json'},body:JSON.stringify({...body,...over})}))}
assert.equal((await req({},'')).status,401);
mode={badAuth:true};assert.equal((await req()).status,401);
mode={};assert.equal((await req({school_id:other})).status,403);
mode={denied:true};assert.equal((await req()).status,403);
mode={missingElement:true};assert.equal((await req()).status,403);
mode={otherSource:true};assert.equal((await req()).status,403);
mode={noReference:true};assert.equal((await (await req()).json()).score,null);
mode={};assert.equal((await (await req({excerpt:'عنوان'})).json()).score,null);
mode={folder:true};const folder=await (await req()).json();assert.equal(folder.score,null);assert.equal(folder.status,'folder_requires_individual_file');
mode={};
assert.equal((await req({confirm_redacted_excerpt:false})).status,422);
assert.equal((await req({excerpt:excerpt+' name@example.com'})).status,422);
assert.equal(apiCalls,0);
mode={invalidQuote:true};assert.equal((await req()).status,502);
mode={};const good=await (await req()).json();assert.equal(good.score,100);assert.equal(good.saved,false);assert.equal(good.official_score,false);
mode={plan:true};const plan=await (await req({source_kind:'plan',source_key:'plan-test',excerpt:excerpt+'\nالتقييم: ممتاز'})).json();
assert.equal(plan.score,100);
assert.equal(JSON.parse(lastModelBody.messages[1].content).reviewer_supplied_excerpt,excerpt);
assert.equal(JSON.stringify(lastModelBody).includes('سر لا يجب إرساله'),false);
mode={plan:true,ratingOnly:true};const unsupported=await(await req({source_kind:'plan',source_key:'plan-test',excerpt})).json();assert.equal(unsupported.score,null);
assert.equal(unsupported.status,'independent_content_missing');
console.log('22 assertions passed: mocked edge authorization, source scope, privacy gate, model grounding and read-only result');
