import assert from 'node:assert/strict';
import {collectQualitySources} from '../sd-evidence-quality-v6816.mjs';
const sample={
 manual:[{id:'m1',title:'شاهد يدوي'},{id:'m1',title:'مكرر'}],
 catalog:[{id:'c1',source_kind:'folder',source_order:1,url:'https://example.test/folder'}],
 plan:{allowed:true,sources:[{source_key:'p1',title:'برنامج 1'},{source_key:'p2',title:'برنامج 2'}],links:[{source_key:'p1',element_id:'e1'},{source_key:'p2',element_id:'e2'}]},
 tamkeen:{can_approve:true,links:[{id:'t1',element_id:'e1',status:'pending'},{id:'t2',element_id:'e2',status:'approved'}],sources:[{source_id:'t3',title:'تقرير'}]},
 live:[{source:{source_id:'l1',title:'تقرير حي'}}]
};
const rows=collectQualitySources(sample,'e1');
assert.equal(rows.length,7);
assert.equal(rows.find(r=>r.key==='p1').status,'مرتبط');
assert.equal(rows.find(r=>r.key==='p2').status,'مرشح');
assert.equal(rows.find(r=>r.key==='t1').status,'بانتظار المراجعة');
assert.equal(rows.some(r=>r.key==='t2'),false);
assert.equal(rows.find(r=>r.key==='c1').folder,true);
assert.equal(rows.find(r=>r.key==='m1').title,'شاهد يدوي');
assert.equal(collectQualitySources({...sample,plan:{...sample.plan,allowed:false},tamkeen:{...sample.tamkeen,can_approve:false}},'e1').length,2);
assert.equal(collectQualitySources({},'e1').length,0);
const duplicate=collectQualitySources({manual:[{id:'m1',url:'https://example.test/evidence.pdf'}],catalog:[{id:'c1',source_url:'https://example.test/evidence.pdf',source_kind:'document'}]},'e1');
assert.equal(duplicate[0].identity,duplicate[1].identity);
const folder=collectQualitySources({manual:[{id:'m2',url:'https://drive.google.com/drive/folders/example'}]},'e1')[0];
assert.equal(folder.folder,true);
assert.equal(folder.isPotentialEvidence,false);
console.log('12 assertions passed: source kinds, per-element links, pending statuses, folder handling and unavailable-source gates');
