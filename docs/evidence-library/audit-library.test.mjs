import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {auditLibrary} from './audit-library.mjs';
const read=x=>JSON.parse(fs.readFileSync(new URL(x,import.meta.url),'utf8'));
const p=read('2027-01-01-preservation.json'),q=read('2027-01-01-proposals.json'),r=read('2027-01-02-reconciliation.json');
test('preserve 137 original ideas and reconcile 128 active reference numbers with 6 additive drafts',()=>{
 const v=auditLibrary(p,q,r);assert.deepEqual(v.summary,{activeReferences:128,previouslySaved:137,previouslyNumericallyMatched:122,addedDrafts:6,stillMissing:0,blocked:2,unmappedPreserved:15,priorAgreedIdeas:7,templateDetailsPresent:116,automaticApprovals:0});assert.equal(v.rows.filter(x=>x.original).length+v.unmatched.length,q.entries.length);
});
test('all ideas stay review only and never prove implementation; staff entries stay unmapped',()=>{
 const v=auditLibrary(p,q,r);for(const row of [...v.rows,...v.unmatched]){assert.equal(row.countsAsEvidence,false);assert.equal(row.eligibleForAutoApproval,false);assert.equal(row.reviewRequired,true);}assert.equal(v.unmatched.filter(x=>x.id.startsWith('staff-')).length,15);assert.equal(v.rows.find(x=>x.id==='17.4').previouslyAgreedIdea,p.approvedAdditions['17.4']);
});
test('11.5 and 14.5 remain blocked; numeric concordance never implies verified identity',()=>{
 const v=auditLibrary(p,q,r);assert.deepEqual(v.rows.filter(x=>x.state==='blocked_reference').map(x=>x.id),['11.5','14.5']);assert.ok(v.rows.every(x=>x.referenceMapping==='numeric_candidate_only'));
});
test('reject a duplicate, unknown or overwriting proposed reference',()=>{
 assert.throws(()=>auditLibrary(p,q,{...r,additions:[...r.additions,{...r.additions[0]}]}));
 assert.throws(()=>auditLibrary(p,q,{...r,additions:[...r.additions,{...r.additions[0],id:'7.1'}]}));
 assert.throws(()=>auditLibrary(p,q,{...r,additions:[...r.additions,{...r.additions[0],id:'1.1'}]}));
 assert.throws(()=>auditLibrary(p,{...q,entries:[...q.entries,q.entries[0]]},r));
});
test('reject a missing or replaced historical agreement',()=>assert.throws(()=>auditLibrary({...p,approvedAdditions:{...p.approvedAdditions,'99.1':'missing'}},q,r)));
