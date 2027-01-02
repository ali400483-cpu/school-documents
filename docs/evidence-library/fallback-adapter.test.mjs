import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildSemanticIndex} from './semantic-library.mjs';
import {buildFallbackDecision,SOURCE_IDS} from './fallback-adapter.mjs';
import {externalCoverage} from './external-coverage.mjs';
import {mountFallbackPanel} from './fallback-view.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const doc=read('2027-01-02-semantic-review.json'),index=buildSemanticIndex(read('2027-01-02-reconciliation.json'),doc);
const id='17.4',fingerprint=index.get(id).referenceFingerprint;
const context={schoolId:'00000000-0000-0000-0000-000000000001',elementId:'00000000-0000-0000-0000-000000000002',referenceId:id,currentFingerprint:fingerprint,schoolCriterionFingerprint:fingerprint,scanId:'synthetic-run',schoolAdmin:true,authorized:true,active:true,hasOfficialDetails:true};
function response(patch={},sourceId='external',c=context){return {schoolId:c.schoolId,elementId:c.elementId,scanId:c.scanId,referenceFingerprint:c.currentFingerprint,scopeVerified:true,sources:SOURCE_IDS.map(id=>({id,state:'complete',approved:0,direct:0,supporting:0,metadata:0,coverageVerified:true,contentReviewed:true,...(id===sourceId?patch:{})}))};}
const decide=(p={},sourceId='external')=>buildFallbackDecision(index,context,response(p,sourceId));
test('suitable actual evidence is always prioritized over a new proposal',()=>{assert.equal(decide({approved:1}).state,'approved_available');assert.equal(decide({direct:1}).state,'review_direct_first');const supporting=decide({supporting:1});assert.equal(supporting.state,'complete_supporting_first');assert.equal(supporting.proposal.countsAsEvidence,false);});
test('no claim of absence with an incomplete, unconnected or metadata-only source',()=>{for(const patch of [{state:'incomplete'},{state:'not_linked'},{state:'unavailable'},{state:'metadata_only'},{state:'available_content_reviewed'},{metadata:1},{coverageVerified:false},{contentReviewed:false}]){const v=decide(patch);assert.equal(v.state,'continue_search');assert.equal(v.proposal,undefined);}});
test('fully exhausted verified corpus permits a review-only requirement, not evidence',()=>{const v=decide();assert.equal(v.state,'propose_missing_evidence');assert.match(v.proposal.requirements,/التحضير وحده لا يكفي/);assert.equal(v.autoApprove,false);assert.equal(v.countsAsEvidence,false);assert.equal(v.proposal.sourceConnectionVerified,false);});
test('deny mismatched schools, element, run, fingerprint, school criterion or admin; reject invalid source claims',()=>{
 const r=response();for(const p of [{schoolId:'00000000-0000-0000-0000-000000000003'},{elementId:'00000000-0000-0000-0000-000000000003'},{scanId:'stale'},{referenceFingerprint:'0'.repeat(32)},{scopeVerified:false}])assert.equal(buildFallbackDecision(index,context,{...r,...p}).state,'blocked');
 for(const p of [{schoolAdmin:false},{authorized:false},{active:false},{schoolCriterionFingerprint:'0'.repeat(32)}])assert.equal(buildFallbackDecision(index,{...context,...p},r).state,'blocked');
 assert.equal(buildFallbackDecision(index,context,{...r,sources:r.sources.slice(1)}).state,'blocked');assert.equal(buildFallbackDecision(index,context,{...r,sources:[...r.sources,r.sources[0]]}).state,'blocked');assert.equal(decide({direct:1,contentReviewed:false}).state,'blocked');
});
test('blocked references do not issue new requirements even when sources are exhausted',()=>{const f=index.get('14.5').referenceFingerprint,c={...context,referenceId:'14.5',currentFingerprint:f,schoolCriterionFingerprint:f};assert.equal(buildFallbackDecision(index,c,response({},'external',c)).state,'reference_blocked');});
test('an in-progress Drive folder with 40 files must not claim complete coverage',()=>{
 const v=externalCoverage({folders:[{last_sync_at:null}],files:Array.from({length:40},(_,i)=>({index_state:i<12?'read':'partial'})),readyCount:40,results:new Map(),attachedCount:0});assert.equal(v.state,'incomplete');assert.equal(v.incompleteFolders,1);assert.equal(v.partialFiles,28);assert.equal(v.remainingAnalysis,40);assert.equal(v.coverageVerified,false);
 assert.equal(decide({state:v.state,coverageVerified:v.coverageVerified}).state,'continue_search');
});
test('legacy external analysis of all indexed files still lacks verified exclusion manifest',()=>{
 const v=externalCoverage({folders:[{last_sync_at:'2027-01-02T00:00:00Z'}],files:[{index_state:'read'}],readyCount:1,results:new Map([['a',{score:22}]])});assert.equal(v.state,'available_content_reviewed');assert.deepEqual(v.reasons,['exclusions_manifest_unverified']);assert.equal(v.knownExcludedCount,null);assert.equal(v.coverageVerified,false);
});
test('uncertain model result and an unreadable file do not prove absence',()=>{const v=externalCoverage({folders:[{last_sync_at:'2027-01-02T00:00:00Z'}],files:[{index_state:'unreadable'},{index_state:'read'}],readyCount:1,results:new Map([['a',{score:null}]])});assert.equal(v.state,'incomplete');assert.equal(v.uncertainResults,1);assert.equal(v.unreadableFiles,1);});
test('draft view remains disabled by default and never has an approve control',()=>{
 const make=tag=>({tag,textContent:'',children:[],dataset:{},append(n){this.children.push(n)},setAttribute(){}}),fake={createElement:make},parent=make('div');
 assert.equal(mountFallbackPanel(fake,parent,{index,context,response:response(),sourceCatalog:doc.sourceCatalog}),null);assert.equal(parent.children.length,0);
 const mounted=mountFallbackPanel(fake,parent,{index,context,response:response(),sourceCatalog:doc.sourceCatalog,stagingEnabled:true});assert.equal(mounted.result.state,'propose_missing_evidence');const all=n=>[n,...n.children.flatMap(all)];assert.equal(all(mounted.section).filter(n=>n.tag==='button').length,0);
});
