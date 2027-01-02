import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewTamkeenFixture,referenceFingerprint} from './tamkeen-source-draft.mjs';
import {buildFallbackDecision,SOURCE_IDS} from './fallback-adapter.mjs';
import {VERSION} from './v72-source-contract/catalog.mjs';
import {FEATURES_VERSION,MATCH_VERSION} from './v72-source-contract/features.mjs';
const schoolId='11111111-1111-4111-8111-111111111111',elementId='22222222-2222-4222-8222-222222222222',wrong='33333333-3333-4333-8333-333333333333';
const request={environment:'synthetic_fixture',schoolId,elementId,from:'2026-12-01',to:'2027-01-01',scanId:'fixture-scan'};
const criterion={id:elementId,school_id:schoolId,is_active:true,title:'تقويم التعلم',details:'أدوات قياس وأمثلة للتقويم البنائي'};
const fingerprint=referenceFingerprint(criterion.title,criterion.details),id='1.1';
const scope={version:'V72-library-scope-fixture-1',school_id:schoolId,element_id:elementId,reference_id:id,current_fingerprint:fingerprint,school_criterion_fingerprint:fingerprint,scope_verified:true,active:true,authorized_school_management:true,has_official_details:true,plan_content_access_verified:false,auto_approval:false,counts_as_evidence:false};
const index=new Map([[id,{id,referenceFingerprint:fingerprint,requirements:'أدوات تقويم موثقة وتحقق من الاستخدام.',sourceCandidates:['T']} ]]);
const payload=()=>({version:FEATURES_VERSION,catalog:{version:VERSION,school_id:schoolId,from:request.from,to:request.to,generated_at:'2027-01-01T18:00:00Z',sources:[
 {source_type:'classroom_visit_report',confirmed_count:2,review_count:0},{source_type:'preparation_report',confirmed_count:1,review_count:1},
 {source_type:'weekly_plan_report',confirmed_count:0,review_count:5},{source_type:'professional_development_report',confirmed_count:0,review_count:0}]},features:[
 {source_type:'classroom_visit_report',feature_key:'observed:'+elementId,label:'استخدام التقويم',basis:'observed_indicator',records_count:2},
 {source_type:'preparation_report',feature_key:'prep:assessment',label:'أدوات التقويم',basis:'documented_field',records_count:1}]});
const output=()=>({version:MATCH_VERSION,results:[
 {source_type:'classroom_visit_report',kind:'supporting',reason:'صلة موثقة بأداة التقويم',feature_keys:['observed:'+elementId],missing:['التحقق من أثرها']},
 {source_type:'preparation_report',kind:'supporting',reason:'خانة تقويم مخططة',feature_keys:['prep:assessment'],missing:['إثبات الممارسة']} ]});
const args=()=>({request,index,loadScope:async()=>({scope:{...scope},criterion:{...criterion}}),loadFeatures:async()=>({payload:payload()}),model:async()=>output()});
test('match four local service contracts, preserve ethics and hold unmapped services',async()=>{
 const result=await reviewTamkeenFixture(args());
 assert.equal(result.reports.length,7);
 assert.equal(result.reports.find(x=>x.sourceType==='ethics_report').state,'protected');
 for(const type of ['ejtaz_report','supervision_report'])assert.equal(result.reports.find(x=>x.sourceType===type).state,'unlinked');
 assert.equal(result.source.supporting,2); assert.equal(result.source.direct,0);assert.equal(result.source.approved,0);
 assert.equal(result.source.coverageVerified,false);assert.equal(result.countsAsEvidence,false);
 assert.ok(result.reports.every(x=>!x.autoApprove&&!x.countsAsEvidence));
});
test('receipt and full canonical reference are verified before using aggregate features',async()=>{
 for(const patch of [{scope_verified:false},{authorized_school_management:false},{school_id:wrong},{active:false},{has_official_details:false},{current_fingerprint:'0'.repeat(32)}]){
  await assert.rejects(reviewTamkeenFixture({...args(),loadScope:async()=>({scope:{...scope,...patch},criterion}),loadFeatures:()=>{assert.fail('source loaded before authorization');}}));
 }
 await assert.rejects(reviewTamkeenFixture({...args(),loadScope:async()=>({scope,criterion:{...criterion,details:'changed'}})}));
 await assert.rejects(reviewTamkeenFixture({...args(),index:new Map([[id,{...index.get(id),referenceIssue:'title_details_conflict'}]])}));
});
test('reference and role rechecked after matching; stale result not returned',async()=>{
 let calls=0;await assert.rejects(reviewTamkeenFixture({...args(),loadScope:async()=>({scope:{...scope,authorized_school_management:++calls===1},criterion})}));
 assert.equal(calls,2);
});
test('reject different school or period in any payload',async()=>{
 for(const patch of [{school_id:wrong},{from:'2026-11-01'}]){
  const p=payload();Object.assign(p.catalog,patch);
  await assert.rejects(reviewTamkeenFixture({...args(),loadFeatures:async()=>({payload:p})}));
 }
});
test('source aggregate features only; no direct or invented evidence',async()=>{
 for(const change of [{kind:'direct'},{feature_keys:['prep:assessment']},{missing:[]},{approved:true}]){
  const r=output();Object.assign(r.results[0],change);
  await assert.rejects(reviewTamkeenFixture({...args(),model:async()=>r}));
 }
});
test('missing structured features are metadata, not a model finding',async()=>{
 const p=payload();p.features=[];const r=await reviewTamkeenFixture({...args(),loadFeatures:async()=>({payload:p}),model:()=>{assert.fail('no features');}});
 assert.equal(r.source.supporting,0);assert.equal(r.source.contentReviewed,false);assert.ok(r.source.metadata>0);
});
test('fallback prioritizes a supporting source; never claims all-source absence',async()=>{
 const context={schoolId,elementId,scanId:request.scanId,referenceId:id,currentFingerprint:fingerprint,schoolCriterionFingerprint:fingerprint,schoolAdmin:true,authorized:true,active:true,hasOfficialDetails:true};
 const decision=source=>buildFallbackDecision(index,context,{schoolId,elementId,scanId:request.scanId,referenceFingerprint:fingerprint,scopeVerified:true,sources:SOURCE_IDS.map(id=>id==='tamkeen'?source:{id,state:'complete',approved:0,direct:0,supporting:0,metadata:0,coverageVerified:true,contentReviewed:true})});
 const yes=await reviewTamkeenFixture(args());assert.equal(decision(yes.source).state,'complete_supporting_first');
 const p=payload();p.features=[];const no=await reviewTamkeenFixture({...args(),loadFeatures:async()=>({payload:p})});
 assert.equal(decision(no.source).state,'continue_search');
});
test('live, browser and absent fixture scope denied before source reads',async()=>{
 for(const environment of ['production','browser',undefined])await assert.rejects(reviewTamkeenFixture({...args(),request:{...request,environment},loadScope:()=>assert.fail('scope loaded')}));
});
test('clipped or redacted details require review instead of a partial match',async()=>{
 for(const details of ['أ'.repeat(4001),'مرجع test@example.com']){
  const updated={...criterion,details},f=referenceFingerprint(updated.title,updated.details);
  await assert.rejects(reviewTamkeenFixture({...args(),index:new Map([[id,{...index.get(id),referenceFingerprint:f}]]),
   loadScope:async()=>({scope:{...scope,current_fingerprint:f,school_criterion_fingerprint:f},criterion:updated}),model:()=>assert.fail('partial criterion used')}));
 }
});
test('remote supervision can be reviewed only after mapped school and period verification',async()=>{
 const {bindSupervisionToDocuments}=await import('./v72-source-contract/supervision-source.mjs');
 const externalSchoolId=wrong,platformId='44444444-4444-4444-8444-444444444444';
 const raw={version:'V72-supervision-draft-1',source_type:'supervision_report',external_school_id:externalSchoolId,platform_id:platformId,
  from:request.from,to:request.to,generated_at:'2027-01-01T18:00:00Z',confirmed_count:2,review_count:0,features:[{feature_key:'supervision:school_safety',records_count:2}]};
 const mapped=bindSupervisionToDocuments(raw,{schoolId,externalSchoolId,platformId,from:request.from,to:request.to});
 const r=output();r.results.push({source_type:'supervision_report',kind:'unsuitable',reason:'سلامة المدرسة لا تثبت التقويم البنائي',feature_keys:[],missing:[]});
 const data=await reviewTamkeenFixture({...args(),loadFeatures:async()=>({payload:payload(),supervisionPayload:mapped}),model:async()=>r});
 assert.equal(data.reports.find(x=>x.sourceType==='supervision_report').state,'unsuitable');
 await assert.rejects(reviewTamkeenFixture({...args(),loadFeatures:async()=>({payload:payload(),supervisionPayload:{...mapped,school_id:wrong}})}));
});
