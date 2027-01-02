import test from 'node:test';
import assert from 'node:assert/strict';
import {VERSION,buildCatalog,reviewInputs,validatePeriod} from './catalog.mjs';
const schoolId='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222';
const opts={schoolId,from:'2026-12-01',to:'2027-01-01'};
const make=()=>({version:VERSION,school_id:schoolId,from:opts.from,to:opts.to,generated_at:'2027-01-01T18:00:00Z',sources:[
 {source_type:'classroom_visit_report',confirmed_count:8,review_count:14},
 {source_type:'preparation_report',confirmed_count:0,review_count:12},
 {source_type:'weekly_plan_report',confirmed_count:0,review_count:5},
 {source_type:'professional_development_report',confirmed_count:0,review_count:0}
]});
const element={id:'33333333-3333-4333-8333-333333333333',school_id:schoolId,is_active:true,title:'التطوير المهني',details:'إجراءات موثقة ونتائج متابعة'};
test('all services represented even if not integrated',()=>assert.equal(buildCatalog(make(),opts).length,7));
test('existing ethics treated as protected, not fabricated',()=>assert.equal(buildCatalog(make(),opts)[0].state,'protected'));
test('approved visit report is available',()=>assert.equal(buildCatalog(make(),opts)[1].state,'available'));
test('draft preparation is not direct evidence',()=>assert.equal(buildCatalog(make(),opts)[2].state,'needs_review'));
test('parent publication mismatch is review only',()=>assert.equal(buildCatalog(make(),opts)[3].state,'needs_review'));
test('zero source is empty not proof of missing compliance',()=>assert.equal(buildCatalog(make(),opts)[4].state,'empty'));
test('unmapped Ejtaaz and supervision do not invent records',()=>assert.ok(buildCatalog(make(),opts).slice(-2).every(x=>x.state==='unlinked'&&x.confirmedCount===null)));
test('wrong school denied',()=>assert.throws(()=>buildCatalog({...make(),school_id:other},opts)));
test('wrong period denied',()=>assert.throws(()=>buildCatalog({...make(),to:'2027-01-02'},opts)));
test('stale protocol denied',()=>assert.throws(()=>buildCatalog({...make(),version:'old'},opts)));
test('missing adapter denied',()=>{const p=make();p.sources.pop();assert.throws(()=>buildCatalog(p,opts));});
test('duplicate type denied',()=>{const p=make();p.sources.push(p.sources[0]);assert.throws(()=>buildCatalog(p,opts));});
test('bogus adapter denied',()=>{const p=make();p.sources[0].source_type='unknown';assert.throws(()=>buildCatalog(p,opts));});
test('unexpected private fields denied',()=>{const p=make();p.sources[0].teacher_id=other;assert.throws(()=>buildCatalog(p,opts));});
test('negative and fractional metrics denied',()=>{for(const value of [-1,1.5,'8']){const p=make();p.sources[0].confirmed_count=value;assert.throws(()=>buildCatalog(p,opts));}});
test('unbounded invalid date period denied',()=>{for(const [a,b] of [['2026-02-30','2027-01-01'],['2024-01-01','2027-01-01'],['2027-01-01','2026-01-01']])assert.throws(()=>validatePeriod(a,b));});
test('element from different school denied',()=>assert.throws(()=>reviewInputs(buildCatalog(make(),opts),{...element,school_id:other},{schoolId})));
test('unrelated source catalog school denied',()=>assert.throws(()=>reviewInputs(buildCatalog({...make(),school_id:other},{...opts,schoolId:other}),element,{schoolId})));
test('empty detail denied',()=>assert.throws(()=>reviewInputs(buildCatalog(make(),opts),{...element,details:''},{schoolId})));
test('only confirmed source is review candidate (neither direct recommendation nor approval)',()=>{const r=reviewInputs(buildCatalog(make(),opts),element,{schoolId});assert.equal(r.candidates.length,1);assert.equal(r.candidates[0].evidenceKind,'supporting');assert.equal(r.autoApprove,false);assert.equal(r.candidates[0].needsContentReview,true);});

test('inactive element denied',()=>assert.throws(()=>reviewInputs(buildCatalog(make(),opts),{...element,is_active:false},{schoolId})));
