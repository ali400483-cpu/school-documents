import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindSupervisionToDocuments,attachSupervision} from './supervision-source.mjs';
import {buildFeatureCatalog,makeMatchInput} from './features.mjs';
import {runMatch} from './match-service.mjs';
const schoolId='11111111-1111-4111-8111-111111111111',externalSchoolId='22222222-2222-4222-8222-222222222222',platformId='33333333-3333-4333-8333-333333333333',elementId='44444444-4444-4444-8444-444444444444';
const from='2024-02-01',to='2024-02-29',generated_at='2024-03-01T00:00:00Z',options={schoolId,from,to},scope={...options,externalSchoolId,platformId};
const p=()=>({version:'V72-supervision-draft-1',source_type:'supervision_report',external_school_id:externalSchoolId,platform_id:platformId,from,to,generated_at,confirmed_count:2,review_count:1,features:[{feature_key:'supervision:student_safety',records_count:1}]});
const basePayload={version:'V72-features-draft-1',catalog:{version:'V72-catalog-draft-1',school_id:schoolId,from,to,generated_at,sources:['classroom_visit_report','preparation_report','weekly_plan_report','professional_development_report'].map(source_type=>({source_type,confirmed_count:0,review_count:0}))},features:[]};
const base=()=>buildFeatureCatalog(basePayload,options);
const element={id:elementId,school_id:schoolId,is_active:true,title:'سلامة الطلاب',details:'متابعة مرافق المدرسة وأمثلة رصد السلامة'};
test('server maps exact LIVE identity to document school and strips remote ids',()=>{
 const result=bindSupervisionToDocuments(p(),scope);assert.equal(result.school_id,schoolId);assert.equal(result.external_school_id,undefined);assert.equal(result.platform_id,undefined);
});
test('rejects a different school, platform or period',()=>{
 for(const patch of [{external_school_id:schoolId},{platform_id:schoolId},{from:'2024-02-02'},{source_type:'ethics_report'}])assert.throws(()=>bindSupervisionToDocuments({...p(),...patch},scope));
});
test('rejects raw identity, observations, ratings, unknown keys and inflated counts',()=>{
 for(const features of [[{...p().features[0],observation:'private'}],[{...p().features[0],rating:'good'}],[{feature_key:'supervision:student_safety',records_count:3}],[{feature_key:'supervision:unknown',records_count:1}],[p().features[0],p().features[0]]])assert.throws(()=>bindSupervisionToDocuments({...p(),features},scope));
 assert.throws(()=>bindSupervisionToDocuments({...p(),teacher_name:'private'},scope));
});
test('zero confirmed or an assigned task does not become a match candidate',()=>{
 const payload=bindSupervisionToDocuments({...p(),confirmed_count:0,review_count:1,features:[]},scope);
 const catalog=attachSupervision(base(),payload,options);assert.equal(catalog.find(x=>x.type==='supervision_report').state,'needs_review');
 assert.equal(makeMatchInput(catalog,element,options).candidates.length,0);
});
test('verified remote features are matched against the exact indicator but never approved',async()=>{
 const supervisionPayload=bindSupervisionToDocuments(p(),scope);
 const result=await runMatch({payload:basePayload,supervisionPayload,element,options,model:async({input})=>{
 assert.equal(input.candidates.length,1);assert.equal(input.candidates[0].sourceType,'supervision_report');assert.equal(input.candidates[0].features[0].label,'متابعة سلامة الطلاب');assert.equal(input.autoApprove,false);
 return {version:'V72-match-draft-1',results:[{source_type:'supervision_report',kind:'supporting',reason:'رصد ميداني للسلامة',feature_keys:['supervision:student_safety'],missing:['التحقق من تطبيق الإجراءات وأثرها']}]};
 }});assert.equal(result.results[0].kind,'supporting');
});
test('cannot attach a remote result from another document school',()=>{
 const payload=bindSupervisionToDocuments(p(),scope);
 assert.throws(()=>attachSupervision(base(),{...payload,school_id:externalSchoolId},options));
});
test('unconnected source remains unlinked without a fabricated count',()=>{
 const item=base().find(x=>x.type==='supervision_report');assert.equal(item.state,'unlinked');assert.equal(item.confirmedCount,null);
});
