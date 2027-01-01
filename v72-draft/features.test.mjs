import test from 'node:test';
import assert from 'node:assert/strict';
import {VERSION} from './catalog.mjs';
import {FEATURES_VERSION,MATCH_VERSION,buildFeatureCatalog,makeMatchInput,validateMatchResult} from './features.mjs';
import {runMatch} from './match-service.mjs';
const schoolId='11111111-1111-4111-8111-111111111111',indicatorId='22222222-2222-4222-8222-222222222222';
const options={schoolId,from:'2026-12-01',to:'2027-01-01'};
const key='observed:'+indicatorId;
const make=()=>({version:FEATURES_VERSION,catalog:{version:VERSION,school_id:schoolId,from:options.from,to:options.to,generated_at:'2027-01-01T18:00:00Z',sources:[
 {source_type:'classroom_visit_report',confirmed_count:8,review_count:14},{source_type:'preparation_report',confirmed_count:2,review_count:12},
 {source_type:'weekly_plan_report',confirmed_count:0,review_count:5},{source_type:'professional_development_report',confirmed_count:0,review_count:0}]},features:[
 {source_type:'classroom_visit_report',feature_key:key,label:'استخدام أساليب التقويم',basis:'observed_indicator',records_count:4},
 {source_type:'preparation_report',feature_key:'prep:strategies',label:'استراتيجيات التدريس',basis:'documented_field',records_count:2}
]});
const element={id:indicatorId,school_id:schoolId,is_active:true,title:'تقويم التعلم',details:'أدوات قياس وأمثلة للتقويم البنائي'};
const input=()=>makeMatchInput(buildFeatureCatalog(make(),options),element,options);
const output=()=>({version:MATCH_VERSION,results:[{source_type:'classroom_visit_report',kind:'supporting',reason:'تمت ملاحظة أساليب التقويم؛ الصلة بالمؤشر تحتاج مراجعة',feature_keys:[key],missing:['نوع أدوات التقويم وأثرها']},{source_type:'preparation_report',kind:'unsuitable',reason:'استراتيجيات التدريس ليست وحدها دليلًا على التقويم',feature_keys:[],missing:[]}]});
test('builds known actual content features across source types',()=>assert.equal(buildFeatureCatalog(make(),options).flatMap(x=>x.features).length,2));
test('rejects wrong school',()=>assert.throws(()=>buildFeatureCatalog({...make(),catalog:{...make().catalog,school_id:indicatorId}},options)));
test('rejects unexpected identity field',()=>{const p=make();p.features[0].teacher_id=schoolId;assert.throws(()=>buildFeatureCatalog(p,options));});
test('rejects unexpected raw catalog field',()=>{const p=make();p.catalog.student_name='redacted';assert.throws(()=>buildFeatureCatalog(p,options));});
test('rejects counts beyond confirmed records',()=>{const p=make();p.features[0].records_count=9;assert.throws(()=>buildFeatureCatalog(p,options));});
test('rejects feature associated with review-only source',()=>{const p=make();p.features[1]={source_type:'weekly_plan_report',feature_key:'weekly:homework',label:'الواجبات',basis:'published_field',records_count:1};assert.throws(()=>buildFeatureCatalog(p,options));});
test('rejects wrong source-specific basis',()=>{const p=make();p.features[0].basis='published_field';assert.throws(()=>buildFeatureCatalog(p,options));});
test('rejects unknown field keys',()=>{const p=make();p.features[1].feature_key='prep:private_note';assert.throws(()=>buildFeatureCatalog(p,options));});
test('rejects duplicate feature',()=>{const p=make();p.features.push(p.features[0]);assert.throws(()=>buildFeatureCatalog(p,options));});
test('does not send count-only candidates to AI',()=>{const p=make();p.features=[];assert.equal(makeMatchInput(buildFeatureCatalog(p,options),element,options).candidates.length,0);});
test('passes actual criterion and examples to model',()=>assert.equal(input().criterion.details,element.details));
test('matching requires same school and active element',()=>assert.throws(()=>makeMatchInput(buildFeatureCatalog(make(),options),{...element,school_id:indicatorId},options)));
test('validated output is supporting for review only',()=>{const a=validateMatchResult(input(),output());assert.equal(a[0].state,'supporting_review');assert.equal(a[0].canAutoApprove,false);assert.equal(a[0].features[0].key,key);});
test('cannot invent feature keys or cite a different source',()=>{const r=output();r.results[0].feature_keys=['prep:strategies'];assert.throws(()=>validateMatchResult(input(),r));});
test('cannot claim direct evidence',()=>{const r=output();r.results[0].kind='direct';assert.throws(()=>validateMatchResult(input(),r));});
test('cannot omit missing proof or source match',()=>{const r=output();r.results[0].missing=[];assert.throws(()=>validateMatchResult(input(),r));assert.throws(()=>validateMatchResult(input(),{...output(),results:[]}));});
test('rejects extra model fields such as approval',()=>{const r=output();r.results[0].approved=true;assert.throws(()=>validateMatchResult(input(),r));});
test('no content means no model call',async()=>{const p=make();p.features=[];assert.deepEqual(await runMatch({payload:p,element,options,model:()=>{throw Error('called');}}),{version:MATCH_VERSION,results:[]});});
test('service invokes model with sanitized content and rejects invalid output',async()=>{
 const e={...element,details:element.details+' test@example.com'};
 const r=await runMatch({payload:make(),element:e,options,model:async({system,input:i})=>{assert.ok(system.includes('لا تعتبر تطابق عنوان'));assert.ok(!JSON.stringify(i).includes('test@example.com'));assert.equal(i.candidates.length,2);return output();}});
 assert.equal(r.results[0].kind,'supporting');
 await assert.rejects(runMatch({payload:make(),element,options,model:async()=>({version:MATCH_VERSION,results:[]})}));
});

test('model output is returned sanitized, not raw',async()=>{const r=output();r.results[0].reason='راجع test@example.com';const returned=await runMatch({payload:make(),element,options,model:async()=>r});assert.ok(!JSON.stringify(returned).includes('test@example.com'));});
