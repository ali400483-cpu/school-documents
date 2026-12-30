import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildLiveEvidenceReport,evidenceMetrics,originalEvidenceUrl,renderReportBody} from '../live-evidence-v70.mjs';

const source={title:'السلوك الوظيفي',description:'الإقرارات الموثقة',report:{scope:'admin',cycle:'first-cycle',total_teachers:45,completed:19,in_progress:3,remaining:26,completion_rate:42.22}};
const input={source,match:{match_reason:'ارتباط بالإقرارات',missing_requirements:'استكمال الإقرارات'},element:{title:'مثال تعليمي'},schoolName:'مدرسة اختبار',readAt:'2026-12-30'};

test('uses reported metrics and does not double count in-progress teachers',()=>{
 const result=buildLiveEvidenceReport(input);assert.equal(result.metrics.total,45);assert.equal(result.metrics.completed,19);assert.equal(result.metrics.remaining,26);assert.equal(result.metrics.inProgress,3);assert.equal(result.metrics.percentage,42.22);assert.deepEqual(result.metrics.issues,[]);
});
test('does not invent omitted data, source links or approval',()=>{
 const result=buildLiveEvidenceReport(input);assert.equal(result.sourceUrl,null);assert.equal(result.snapshot,null);assert.equal(result.status,'لم يُرشّح بعد');assert.match(result.limitation,/ليست نسبة تحقق المؤشر/);
 const m=evidenceMetrics({completed:0,remaining:' ',completion_rate:null});assert.equal(m.completed,0);assert.equal(m.remaining,null);assert.equal(m.percentage,null);
});
test('keeps approval snapshot separate from the live report',()=>{
 const result=buildLiveEvidenceReport({...input,link:{status:'approved',approved_snapshot:{total_teachers:45,completed:10,completion_rate:22.22}}});assert.equal(result.metrics.percentage,42.22);assert.equal(result.snapshot.percentage,22.22);assert.equal(result.snapshot.remaining,null);assert.equal(result.status,'معتمد ومرتبط');
});
test('flags inconsistent data rather than modifying numbers',()=>{
 const result=evidenceMetrics({total_teachers:45,completed:50,remaining:2,in_progress:3,completion_rate:104});assert.equal(result.percentage,104);assert.ok(result.issues.length>=3);
});
test('only opens provided secure original Tamkeen links without credentials',()=>{
 assert.equal(originalEvidenceUrl('https://ibn-roshd.tamkeen-schools.com/report?cycle=1'),'https://ibn-roshd.tamkeen-schools.com/report?cycle=1');
 for(const url of ['javascript:alert(1)','http://ibn-roshd.tamkeen-schools.com/','https://tamkeen-schools.com.bad.example/','https://a.tamkeen-schools.com/?token=abc','https://a.tamkeen-schools.com/#access_token=foo','https://user:pass@tamkeen-schools.com/'])assert.equal(originalEvidenceUrl(url),null);
});
test('distinguishes scope and workflow statuses',()=>{
 for(const [status,label] of [['pending','بانتظار المراجعة والاعتماد'],['rejected','مرفوض'],['revision_required','يحتاج استكمالًا']])assert.equal(buildLiveEvidenceReport({...input,link:{status}}).status,label);
 assert.equal(buildLiveEvidenceReport({...input,source:{...source,report:{scope:'teacher'}}}).scope,'حساب المعلم');
});
test('report renderer uses text content and does not parse supplied HTML',()=>{
 const doc={createElement(tag){return {tag,children:[],textContent:'',append(n){this.children.push(n)}}}};
 const root=doc.createElement('main');
 const report=buildLiveEvidenceReport({...input,source:{...source,description:'<img src=x onerror=alert(1)>'}});
 renderReportBody(doc,root,report);
 assert.ok(root.children.some(x=>x.textContent==='<img src=x onerror=alert(1)>'));
 assert.ok(root.children.every(x=>x.tag!=='img'));
});
