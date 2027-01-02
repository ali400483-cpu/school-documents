import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildSemanticIndex,reviewProposal} from './semantic-library.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const rec=read('2027-01-02-reconciliation.json'),doc=read('2027-01-02-semantic-review.json');
test('128 numeric candidates, 115 review drafts and 13 blocked: no school data and no auto-approval',()=>{
 const i=buildSemanticIndex(rec,doc);assert.equal(i.size,128);assert.equal([...i.values()].filter(r=>r.reviewState==='proposal_requirements_drafted').length,115);assert.equal([...i.values()].filter(r=>r.referenceIssue==='missing_details').length,12);assert.equal(i.get('14.5').referenceIssue,'title_details_conflict');assert.ok([...i.values()].every(r=>!r.autoApproval&&!r.countsAsEvidence&&!r.sourceConnectionVerified));
});
test('matching content fingerprint permits human review only; source routes are not verified',()=>{
 const i=buildSemanticIndex(rec,doc),r=i.get('17.4');const v=reviewProposal(i,{id:r.id,currentFingerprint:r.referenceFingerprint,hasOfficialDetails:true});assert.equal(v.state,'draft_for_human_review');assert.equal(v.autoApproval,false);assert.equal(v.countsAsEvidence,false);assert.equal(v.sourceConnectionVerified,false);assert.match(v.requirements,/التحضير وحده لا يكفي/);assert.match(i.get('14.1').requirements,/لا المصدر الوحيد/);
});
test('reference drift, missing details, conflict and unmatched staff entries stop retrieval',()=>{
 const i=buildSemanticIndex(rec,doc),r=i.get('17.4');assert.equal(reviewProposal(i,{id:r.id,currentFingerprint:'0'.repeat(32),hasOfficialDetails:true}).reason,'reference_changed_or_unverified');
 assert.equal(reviewProposal(i,{id:r.id,currentFingerprint:r.referenceFingerprint,hasOfficialDetails:false}).reason,'missing_details');
 for(const id of ['14.5','11.5']){const e=i.get(id);assert.equal(reviewProposal(i,{id,currentFingerprint:e.referenceFingerprint,hasOfficialDetails:true}).state,'blocked');}
 assert.equal(reviewProposal(i,{id:'staff-teaching.1',currentFingerprint:r.referenceFingerprint,hasOfficialDetails:true}).reason,'unmapped_reference');
});
test('reject changed evidence flags, missing records, duplicate numbers, invalid source and removed known reference hold',()=>{
 const replace=patch=>({...doc,records:[{...doc.records[0],...patch},...doc.records.slice(1)]});
 assert.throws(()=>buildSemanticIndex(rec,replace({countsAsEvidence:true})));
 assert.throws(()=>buildSemanticIndex(rec,replace({sourceCandidates:['unknown']})));
 assert.throws(()=>buildSemanticIndex(rec,{...doc,records:doc.records.slice(1)}));
 assert.throws(()=>buildSemanticIndex(rec,{...doc,records:[...doc.records,doc.records[0]]}));
 assert.throws(()=>buildSemanticIndex(rec,{...doc,records:doc.records.map(r=>r.id==='14.5'?({...r,referenceIssue:null,reviewState:'proposal_requirements_drafted'}):r)}));
});
