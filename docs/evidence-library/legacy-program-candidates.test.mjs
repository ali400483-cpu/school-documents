import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyProgramCandidates,readLegacyProgramCandidates} from './legacy-program-candidates.mjs';
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const scope={schoolId:id(1),elementId:id(2)},program=id(3),other=id(4);
const key=(kind,p,n)=>kind+':'+p+':'+String(n).repeat(32);
const link=(n,k,e=scope.elementId)=>({id:id(n),sd_school_id:scope.schoolId,element_id:e,source_key:k});
function fixture(){const k1=key('program-file',program,1),k2=key('program-legacy-file',program,2),k3=key('program-url',other,3);
 return {bridge:{enabled:true,allowed:true,sources:[
  {source_key:k1,kind:'program_file',program_id:program,program_title:'برنامج الأسرة',path:'private/file'},
  {source_key:k2,kind:'program_file',program_id:program,program_title:'برنامج الأسرة',path:'legacy/file'},
  {source_key:k3,kind:'program_url',program_id:other,program_title:'برنامج الأسرة',url:'https://example.invalid'},
  {source_key:'plan:'+id(10),kind:'plan_reference',program_title:'الخطة العامة'}],
  links:[link(11,k1),link(12,k2),link(13,k3),link(14,'plan:'+id(10)),link(15,k1,id(9)),link(16,key('program-file',other,5))]},
 manager:{version:'V67.12',school_id:scope.schoolId,elements:[{id:scope.elementId,standard_number:9,element_number:2}],program_links:[]}};
}
const run=f=>legacyProgramCandidates(f.bridge,f.manager,scope);
test('existing sources deduplicate by program identity, not matching title',()=>{
 const v=run(fixture());assert.equal(v.candidates.length,2);
 assert.equal(v.candidates.find(x=>x.programId===program).verifiedLegacySources,2);assert.equal(v.reference,'9.2');
 assert.equal(v.nonProgramLinks,1);assert.equal(v.unresolvedLegacyLinks,1);assert.equal(v.coverageVerified,false);
 assert.ok(v.candidates.every(x=>x.requiresHumanReview&&!x.autoApprove&&!x.countsAsEvidence));
 assert.ok(!JSON.stringify(v).includes('private/file'));assert.ok(!JSON.stringify(v).includes('https://'));
});
test('existing suggested/approved/rejected relations are retained, not reclassified',()=>{
 for(const [status,state] of [['suggested','existing_review_candidate'],['approved','existing_approved_relation'],['rejected','previously_rejected']]){
  const f=fixture();f.manager.program_links=[{id:id(20),sd_school_id:scope.schoolId,element_id:scope.elementId,program_id:program,status}];
  assert.equal(run(f).candidates[0].state,state);
 }
});
test('unlinked, denied, wrong school, wrong criterion and wrong version fail closed',()=>{
 for(const edit of [f=>{f.bridge.allowed=false},f=>{f.bridge.enabled=false},f=>{f.manager.school_id=id(99)},f=>{f.manager.elements[0].id=id(99)},f=>{f.manager.version='old'},f=>{f.bridge.links[2].sd_school_id=id(99)}]){const f=fixture();edit(f);assert.throws(()=>run(f));}
});
test('missing or mismatched source cannot create a valid candidate',()=>{
 const f=fixture();f.bridge.sources[0].program_id=other;f.bridge.sources[1].kind='appendix_file';
 const v=run(f);assert.equal(v.candidates.length,1);assert.equal(v.unresolvedLegacyLinks,3);
});
test('duplicate link ids, duplicate source keys and conflicting program title denied',()=>{
 for(const edit of [f=>f.bridge.links.push(f.bridge.links[0]),f=>f.bridge.sources.push(f.bridge.sources[0]),f=>{f.bridge.sources[1].program_title='different'}]){const f=fixture();edit(f);assert.throws(()=>run(f));}
});
test('only two protected read RPCs used; no calls if disabled or scope changes',async()=>{
 const f=fixture(),calls=[],db={rpc:async(name,args)=>{calls.push([name,args]);return {data:name==='sd_plan_bridge_load_v65'?f.bridge:f.manager}}};
 await assert.rejects(readLegacyProgramCandidates({db,scope,isCurrentScope:()=>true}));
 assert.equal(calls.length,0);
 const v=await readLegacyProgramCandidates({db,scope,isCurrentScope:()=>true,enabled:true});assert.equal(v.candidates.length,2);
 assert.deepEqual(calls.map(x=>x[0]),['sd_plan_bridge_load_v65','sd_plan_manager_details_v67']);
 let i=0;await assert.rejects(readLegacyProgramCandidates({db,scope,isCurrentScope:()=>++i===1,enabled:true}));
});
