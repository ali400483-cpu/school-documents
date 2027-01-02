import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePlanProjection,mountPlanEvidenceFixture} from './plan-handoff-view.mjs';
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const scope={school_id:id(1),program_link_id:id(2),program_id:id(3),element_id:id(4)};
const row={id:id(5),title:'ملف مراجَع <b>خاص</b>',source_kind:'documents',source_id:id(6),evidence_kind:'document_reviewed',approved_at:'2027-01-01T10:00:00Z'};
const payload=()=>({version:'V72-plan-handoff-fixture-1',...scope,evidence:[{...row},{...row,id:id(7),source_id:id(8),title:'تقرير مساند',source_kind:'tamkeen',evidence_kind:'supporting'}]});
function doc(){const make=tag=>({tag,textContent:'',children:[],setAttribute(){},append(n){this.children.push(n)},replaceChildren(...n){this.children=n;}});return {createElement:make};}
const all=n=>[n,...n.children.flatMap(all)];
test('school, program, relation and criterion must match exact trusted scope',()=>{
 for(const k of Object.keys(scope))assert.throws(()=>validatePlanProjection({...payload(),[k]:id(99)},scope));
});
test('reject extra score, URL, raw snapshot, invalid approval or duplicate source',()=>{
 for(const patch of [{score:99},{url:'https://example.invalid'},{approved_snapshot:{}},{evidence_kind:'pending'},{approved_at:'bad'}]){
  const p=payload();Object.assign(p.evidence[0],patch);assert.throws(()=>validatePlanProjection(p,scope));
 }
 const p=payload();p.evidence.push({...p.evidence[0],id:id(20)});assert.throws(()=>validatePlanProjection(p,scope));
});
test('disabled by default, renders only titles and approved kind; no links or controls',()=>{
 const d=doc(),parent=d.createElement('div');
 assert.equal(mountPlanEvidenceFixture(d,parent,{scope,payload:payload()}),null);
 const v=mountPlanEvidenceFixture(d,parent,{fixtureEnabled:true,scope,payload:payload()});
 assert.equal(v.count,2);assert.ok(all(parent).some(x=>x.textContent===row.title));assert.ok(all(parent).some(x=>x.textContent==='شاهد مساند معتمد للعرض'));
 assert.ok(!all(parent).some(x=>['a','button','input'].includes(x.tag)));
 assert.ok(all(parent).some(x=>x.textContent.includes('لا يغيّر')));
});
test('an empty projection replaces earlier program contents and has no fabricated evidence',()=>{
 const d=doc(),parent=d.createElement('div');
 mountPlanEvidenceFixture(d,parent,{fixtureEnabled:true,scope,payload:payload()});
 const v=mountPlanEvidenceFixture(d,parent,{fixtureEnabled:true,scope,payload:{...payload(),evidence:[]}});
 assert.equal(v.count,0);assert.ok(!all(parent).some(x=>x.textContent===row.title));
});
test('invalid new scope or disabling fixture clears the old program, never leaks stale titles',()=>{
 const d=doc(),parent=d.createElement('div');
 mountPlanEvidenceFixture(d,parent,{fixtureEnabled:true,scope,payload:payload()});
 assert.throws(()=>mountPlanEvidenceFixture(d,parent,{fixtureEnabled:true,scope:{...scope,school_id:id(99)},payload:payload()}));
 assert.equal(parent.children.length,0);
 mountPlanEvidenceFixture(d,parent,{fixtureEnabled:true,scope,payload:payload()});
 assert.equal(mountPlanEvidenceFixture(d,parent,{}),null);assert.equal(parent.children.length,0);
});
