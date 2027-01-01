import {test} from 'node:test';
import assert from 'node:assert/strict';
import {criterionFromDetail,loadCriterion} from './criterion.mjs';
import {stagingAllowed,defaultPeriod} from './preview-integration.mjs';
const schoolId='11111111-1111-4111-8111-111111111111',elementId='22222222-2222-4222-8222-222222222222';
const scope={schoolId,elementId};
const detail={element_id:elementId,title:'تقويم التعلم',details:'تفاصيل المعيار',template_details:'أمثلة معتمدة',suggestions:[{title:'غير معتمد'}]};
test('uses both school and official template details without unverified suggestions',()=>{
 const value=criterionFromDetail(detail,scope);assert.equal(value.details,'تفاصيل المعيار\n\nأمثلة معتمدة');assert.equal(value.school_id,schoolId);assert.equal(value.is_active,true);
 assert.equal(criterionFromDetail(JSON.stringify(detail),scope).details,value.details);
 assert.equal(criterionFromDetail({...detail,template_details:detail.details},scope).details,detail.details);
});
test('refuses missing, foreign or insufficient indicator context',()=>{
 for(const x of [null,'invalid',{...detail,element_id:schoolId},{...detail,details:' ',template_details:''},{...detail,title:''}])assert.throws(()=>criterionFromDetail(x,scope));
});
test('refuses authorization errors and sends only exact school/element to canonical RPC',async()=>{
 const d=await loadCriterion({rpc:async(n,args)=>{assert.equal(n,'sd_tamkeen_element_details_v684');assert.deepEqual(args,{p_sd_school_id:schoolId,p_element_id:elementId});return {data:detail};}},scope);
 assert.equal(d.id,elementId);
 await assert.rejects(loadCriterion({rpc:async()=>({error:'denied',data:detail})},scope));
});
test('blocks disabled configuration and official host or database',()=>{
 const live='https://tuojlwdfqoiohkkcuqqj.supabase.co',stage='https://stage-example.supabase.co',origin='https://preview.example.test';
 assert.equal(stagingAllowed(null,{origin,dbUrl:stage}),false);
 for(const host of ['https://tamkeen-schools.com','https://documents.tamkeen-schools.com'])assert.equal(stagingAllowed({origin:host,dbUrl:stage},{origin:host,dbUrl:stage}),false);
 for(const host of [live,'https://hnpssbfoioxnbgkefacm.supabase.co','https://qorcescvkfhwgqgphzcj.supabase.co'])assert.equal(stagingAllowed({origin,dbUrl:host},{origin,dbUrl:host}),false);
 assert.equal(stagingAllowed({origin,dbUrl:stage},{origin,dbUrl:live}),false);
});
test('only an exact configured staging origin and database may launch',()=>{
 const origin='https://preview.example.test',dbUrl='https://stagingfixture.supabase.co',config={origin,dbUrl};
 assert.equal(stagingAllowed(config,{origin,dbUrl}),true);
 assert.equal(stagingAllowed(config,{origin:'https://other.example.test',dbUrl}),false);
 const local={origin:'http://127.0.0.1:8080',dbUrl:'http://127.0.0.1:54321'};
 assert.equal(stagingAllowed(local,local),true);
 assert.equal(stagingAllowed({...local,dbUrl},{...local,dbUrl}),false);
});
test('default period is 30 inclusive calendar days in Riyadh',()=>{
 assert.deepEqual(defaultPeriod(new Date('2027-01-01T22:00:00Z')),{from:'2026-12-04',to:'2027-01-02'});
});
