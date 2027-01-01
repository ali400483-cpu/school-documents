import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildLiveEvidenceReport,evidenceMetrics,originalEvidenceUrl,renderReportBody,adminFollowup,verifiedCharterLink,renderAchievementReport,verifiedPracticeSample,buildRasterPdf,archiveApprovedEvidence} from '../live-evidence-v70.mjs';

const source={source_type:'ethics_report',title:'السلوك الوظيفي',description:'الإقرارات الموثقة',report:{scope:'admin',cycle:'first-cycle',total_teachers:45,completed:19,in_progress:3,remaining:26,not_started:23,completion_rate:42.22,generated_at:'2026-12-30T05:00:00Z'}};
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
test('V70.1 preserves source generation timestamp and not-started separately',()=>{
 const result=buildLiveEvidenceReport(input);assert.equal(result.metrics.notStarted,23);assert.equal(result.generatedAt,'2026-12-30T05:00:00Z');assert.equal(result.ethics,true);assert.equal(result.adminFollowup,null);
});
test('V70.1 administrator followup only rendered for admin and no scores copied',()=>{
 const details={submitted:8,draft:3,not_started:34,scores:[5],notes:['private']};
 const result=buildLiveEvidenceReport({...input,source:{...source,report:{...source.report,admin_followup:details}}});assert.equal(result.adminFollowup.rows[0][1],'8');assert.equal(result.adminFollowup.rows[2][1],'34');assert.deepEqual(result.adminFollowup.issues,[]);assert.equal(JSON.stringify(result).includes('private'),false);
 assert.equal(adminFollowup({...source.report,scope:'teacher',admin_followup:details}),null);
});
test('V70.1 existing snapshots remain unchanged and admin snapshot kept separately',()=>{
 const result=buildLiveEvidenceReport({...input,source:{...source,report:{...source.report,admin_followup:{submitted:8,draft:3,not_started:34}}},link:{status:'approved',reviewed_at:'2026-12-29',approved_snapshot:{scope:'admin',total_teachers:45,completed:10,completion_rate:22.22,admin_followup:{submitted:2,draft:1,not_started:42}}}});
 assert.equal(result.snapshotAdmin.rows[0][1],'2');assert.equal(result.adminFollowup.rows[0][1],'8');assert.equal(result.approvedAt,'2026-12-29');
});
test('V70.2 charter link is shown only with official verified route and verification date',()=>{
 const url='https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics';
 assert.equal(buildLiveEvidenceReport({...input,source:{...source,report_url:url}}).sourceUrl,null);
 const config={report_url:url,report_link_verified_at:'2026-12-30T05:00:00Z'};
 assert.equal(verifiedCharterLink(config).url,url);
 assert.equal(buildLiveEvidenceReport({...input,source:{...source,...config}}).sourceUrl,url);
 for(const u of ['https://tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics','https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics&token=abc','https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=library','https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics&open=ethics'])assert.equal(verifiedCharterLink({...config,report_url:u}),null);
 assert.equal(verifiedCharterLink({...config,report_link_verified_at:'invalid'}),null);
});

/* V70.3: exercise the actual refresh function and its button binding in index.html.
   Only synthetic read RPCs; never connect to school data. */
import {readFileSync} from 'node:fs';

function refreshFixture(){
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const start=html.indexOf('async function refreshLive(){');
 const binding="btn(live,'تحديث الآن',refreshLive);";
 const end=html.indexOf(binding,start);
 assert.ok(start>=0&&end>start,'refresh function or button binding missing');
 const calls=[], status={}, dialog={isConnected:true}, liveBody={renders:0,replaceChildren(){this.renders++;}};
 let mode='success', aborted=false, click;
 const db={rpc(name,args){
   calls.push({name,args});
   return {abortSignal(signal){
     if(mode==='timeout')return new Promise(()=>{signal.addEventListener('abort',()=>{aborted=true;},{once:true});});
     if(mode==='error' || (mode==='second-error'&&name==='sd_tamkeen_live_links_v685'))return Promise.reject(Error('FIXTURE_READ_FAILED'));
     return Promise.resolve({data:[]});
   }};
 }};
 const helperStart=html.indexOf('async function sdLiveReadWithTimeout('),helperEnd=html.indexOf('// V71 report presentation only',helperStart);
 const run=new Function('db','check','d','liveStatus','liveBody','args','e','node','setTimeout','live','btn','school','schoolId',
   'let refreshing=false,liveActionBusy=false;\n'+html.slice(helperStart,helperEnd)+html.slice(start,end+binding.length));
 run(db,r=>r.data,dialog,status,liveBody,{p_sd_school_id:'fixture-school'},{id:'fixture-element'},()=>{},(fn,ms)=>{assert.equal(ms,12000);return setTimeout(fn,15);},{},(_parent,_label,handler)=>{click=handler;},{id:'fixture-school'},'fixture-school');
 assert.equal(typeof click,'function');
 return {calls,status,dialog,liveBody,click,setMode(value){mode=value;},wasAborted:()=>aborted};
}
test('V70.3 manual refresh reads matching reports and links within the same school and element',async()=>{
 const f=refreshFixture();await f.click();
 assert.deepEqual(f.calls.map(c=>c.name),['sd_tamkeen_element_matches_v685','sd_tamkeen_live_links_v685']);
 for(const call of f.calls)assert.deepEqual(call.args,{p_sd_school_id:'fixture-school',p_element_id:'fixture-element'});
 assert.equal(f.liveBody.renders,1);assert.match(f.status.textContent,/آخر قراءة/);
});
test('V70.3 failed second read does not replace previously rendered report',async()=>{
 const f=refreshFixture();await f.click();f.setMode('second-error');await f.click();
 assert.equal(f.calls.length,4);assert.equal(f.liveBody.renders,1);assert.match(f.status.textContent,/FIXTURE_READ_FAILED/);
});
test('V70.3 timeout aborts the read and allows a subsequent successful refresh',async()=>{
 const f=refreshFixture();await f.click();f.setMode('timeout');await f.click();
 assert.equal(f.wasAborted(),true);assert.equal(f.liveBody.renders,1);assert.match(f.status.textContent,/انتهت مهلة/);
 f.setMode('success');await f.click();assert.equal(f.liveBody.renders,2);assert.match(f.status.textContent,/آخر قراءة/);
});
test('V70.3 overlapping refreshes do not start competing requests',async()=>{
 const f=refreshFixture();f.setMode('timeout');const first=f.click();await f.click();
 assert.equal(f.calls.length,1);await first;assert.equal(f.wasAborted(),true);
});
test('V70.3 a disconnected dialog never refreshes or renders',async()=>{
 const f=refreshFixture();f.dialog.isConnected=false;await f.click();
 assert.equal(f.calls.length,0);assert.equal(f.liveBody.renders,0);
});


test('V70.3 print metadata localizes known cycle and zoned source timestamp without changing raw data',()=>{
 const doc={createElement(tag){return {tag,children:[],textContent:'',append(n){this.children.push(n)}}}};
 const root=doc.createElement('main');
 const report=buildLiveEvidenceReport(input);
 renderReportBody(doc,root,report);
 const meta=root.children.find(x=>x.className==='v70-facts v70-context');
 assert.ok(meta);const values=meta.children.map(x=>x.children[1].textContent);
 assert.equal(values[3],'الدورة الأولى');assert.match(values[4],/08:00:00/);assert.match(values[4],/بتوقيت السعودية/);
 assert.equal(report.generatedAt,'2026-12-30T05:00:00Z');assert.equal(report.cycle,'first-cycle');
 assert.equal(values[5],input.readAt);
 assert.ok(root.children.some(x=>x.className==='v70-facts v70-metrics'));
});
test('V70.3 print does not invent dates or cycle labels',()=>{
 const doc={createElement(tag){return {tag,children:[],textContent:'',append(n){this.children.push(n)}}}};
 const root=doc.createElement('main');
 renderReportBody(doc,root,buildLiveEvidenceReport({...input,source:{...source,report:{cycle:'custom-cycle',generated_at:'not-a-date'}}}));
 const values=root.children.find(x=>x.className==='v70-facts v70-context').children.map(x=>x.children[1].textContent);
 assert.equal(values[3],'custom-cycle');assert.equal(values[4],'not-a-date');
});

function executiveFixture(){
 const doc={createElement(tag){return {tag,children:[],textContent:'',style:{},setAttribute(){},append(n){this.children.push(n)}}}};
 return {doc,root:doc.createElement('main')};
}
function allText(n){return [n.textContent,...n.children.flatMap(c=>[allText(c)])].join(' ');}
test('V70.4 executive report contains achievements and omits internal diagnostics without altering report',()=>{
 const {doc,root}=executiveFixture();
 const report=buildLiveEvidenceReport({...input,link:{status:'pending',review_notes:'PRIVATE_REVIEW'}});
 renderAchievementReport(doc,root,report);
 const text=allText(root);
 for(const value of ['45','19','3','23','26','42.22%','الدورة الأولى','بانتظار المراجعة والاعتماد'])assert.ok(text.includes(value),value);
 for(const value of ['PRIVATE_REVIEW','صلة الشاهد بالعنصر','متطلبات الاستكمال','لا تتوافر نسخة','لم يزوّد المصدر','شاهد داعم','first-cycle'])assert.ok(!text.includes(value),value);
 assert.equal(report.reviewNotes,'PRIVATE_REVIEW');assert.equal(report.metrics.completed,19);
});
test('V70.4 approved executive print uses saved metrics only, never live values',()=>{
 const {doc,root}=executiveFixture();
 const report=buildLiveEvidenceReport({...input,link:{status:'approved',approved_at:'2026-12-29T05:00:00Z',approved_snapshot:{scope:'admin',total_teachers:45,completed:10,completion_rate:22.22}}});
 renderAchievementReport(doc,root,report,{archived:true});
 const text=allText(root);
 assert.match(text,/22\.22%/);assert.doesNotMatch(text,/42\.22%/);assert.match(text,/وقت|عند الاعتماد/);assert.doesNotMatch(text,/2026\/12\/30|الدورة الأولى/);
 assert.throws(()=>renderAchievementReport(doc,root,buildLiveEvidenceReport(input),{archived:true}),/لا تتوافر/);
});
test('official layout labels live and frozen versions and preserves provenance without inventing links',()=>{
 const url='https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics';
 const report=buildLiveEvidenceReport({...input,readAt:'2026-12-31T11:30:00Z',
   source:{...source,report_url:url,report_link_verified_at:'2026-12-30T06:00:00Z'},
   link:{status:'approved',approved_at:'2026-12-29T05:00:00Z',
     approved_snapshot:{scope:'admin',cycle:'first-cycle',generated_at:'2026-12-29T03:00:00Z',total_teachers:45,completed:10,completion_rate:22.22}}});
 const live=executiveFixture(),saved=executiveFixture();
 renderAchievementReport(live.doc,live.root,report);renderAchievementReport(saved.doc,saved.root,report,{archived:true});
 const a=allText(live.root),b=allText(saved.root);
 assert.match(a,/مدرسة اختبار/);assert.match(a,/حالة ربط الشاهد: معتمد ومرتبط/);
 assert.match(a,/قراءة حية مستقلة/);assert.match(a,/آخر قراءة من المصدر/);assert.match(a,/02:30:00 م/);
 assert.match(a,/تم التحقق من الرابط/);assert.match(a,/لا تمثل نسبة تحقق المؤشر ولا تقييم الخطة التشغيلية/);
 assert.match(b,/حالة النسخة: معتمدة ومحفوظة/);assert.match(b,/تاريخ الاعتماد/);
 assert.doesNotMatch(b,/آخر قراءة من المصدر|قراءة حية مستقلة|تم التحقق من الرابط|42\.22%/);
 const liveSource=live.root.children.find(x=>x.className==='v70-practical-source');assert.equal(liveSource.children.find(x=>x.tag==='a').href,url);
 const savedSource=saved.root.children.find(x=>x.className==='v70-practical-source');assert.equal(savedSource.children.some(x=>x.tag==='a'),false);
 assert.equal(report.metrics.completed,19);assert.equal(report.snapshot.completed,10);
});
test('V70.4 incomplete or inconsistent source data is never replaced by a made-up progress bar',()=>{
 const {doc,root}=executiveFixture();
 const report=buildLiveEvidenceReport({...input,source:{...source,report:{total_teachers:45,completed:50,completion_rate:110}}});
 renderAchievementReport(doc,root,report);
 assert.match(allText(root),/110%/);assert.match(allText(root),/تحتاج تحققًا|يتجاوز الإجمالي|لا تطابق/);
 assert.ok(!JSON.stringify(root).includes('v70-exec-fill'));
});

const practiceSample={schema_version:1,kind:'redacted_completed_acknowledgement',cycle:'first-cycle',read_domains:8,answered_items:64,acknowledgement_recorded:true,submission_recorded:true,teacher_id:'PRIVATE_ID',scores:[5],notes:'PRIVATE_NOTE'};
test('V70.5 sample requires source attestation, admin scope and the same cycle, never inferred from counts',()=>{
 assert.equal(verifiedPracticeSample(source.report),null);
 const raw={...source.report,practice_sample:practiceSample};
 assert.deepEqual(verifiedPracticeSample(raw),{readDomains:8,answeredItems:64,acknowledgementRecorded:true,submissionRecorded:true});
 for(const invalid of [{...raw,scope:'teacher'},{...raw,completed:0},{...raw,cycle:'another-cycle'},{...raw,practice_sample:{...practiceSample,answered_items:63}},{...raw,practice_sample:{...practiceSample,submission_recorded:false}}])assert.equal(verifiedPracticeSample(invalid),null);
 const report=buildLiveEvidenceReport({...input,source:{...source,report:raw}});
 assert.doesNotMatch(JSON.stringify(report),/PRIVATE_ID|PRIVATE_NOTE/);
 const {doc,root}=executiveFixture();renderAchievementReport(doc,root,report);
 assert.match(allText(root),/نموذج مكتمل/);assert.match(allText(root),/8 \/ 8/);assert.match(allText(root),/64 \/ 64/);assert.doesNotMatch(allText(root),/PRIVATE_ID|PRIVATE_NOTE/);
});
test('V70.5 archived report never substitutes live practice for missing historical proof',()=>{
 const report=buildLiveEvidenceReport({...input,source:{...source,report:{...source.report,practice_sample:practiceSample}},link:{status:'approved',approved_snapshot:{...source.report}}});
 assert.ok(report.practiceSample);assert.equal(report.snapshotPractice,null);
 const {doc,root}=executiveFixture();renderAchievementReport(doc,root,report,{archived:true});
 assert.doesNotMatch(allText(root),/نموذج مكتمل/);
 const approved=buildLiveEvidenceReport({...input,link:{status:'approved',approved_snapshot:{...source.report,practice_sample:practiceSample}}});
 const old=executiveFixture();renderAchievementReport(old.doc,old.root,approved,{archived:true});assert.match(allText(old.root),/محفوظ ضمن بيانات الاعتماد/);
});

test('ministry document is supplementary, never a substitute for the practical Tamkeen reference; historical link only when saved',()=>{
 const current=buildLiveEvidenceReport(input);
 assert.equal(current.sourceUrl,null);
 assert.equal(new URL(current.officialReference.url).hostname,'www.moe.gov.sa');
 const {doc,root}=executiveFixture();renderAchievementReport(doc,root,current);
 const currentText=allText(root);
 assert.match(currentText,/المرجع العملي — تمكين معلم/);assert.match(currentText,/لا يتوفر نموذج ممارسة موثّق/);
 assert.match(currentText,/مرجع تنظيمي إضافي — وزارة التعليم/);assert.match(currentText,/لا تُعد شاهدًا على التنفيذ/);
 assert.ok(currentText.indexOf('المرجع العملي')<currentText.indexOf('مرجع تنظيمي إضافي'));
 const old=buildLiveEvidenceReport({...input,link:{status:'approved',approved_snapshot:{...source.report}}});
 const a=executiveFixture();renderAchievementReport(a.doc,a.root,old,{archived:true});assert.doesNotMatch(allText(a.root),/مرجع تنظيمي إضافي/);
 assert.match(allText(a.root),/لا يتوفر نموذج ممارسة موثّق محفوظ في هذه النسخة/);
 const ref={url:current.officialReference.url,decision_date:current.officialReference.decisionDate};
 const saved=buildLiveEvidenceReport({...input,link:{status:'approved',approved_snapshot:{...source.report,official_charter_reference:ref}}});
 const b=executiveFixture();renderAchievementReport(b.doc,b.root,saved,{archived:true});assert.match(allText(b.root),/مرجع تنظيمي إضافي/);
 const unsafe=buildLiveEvidenceReport({...input,link:{status:'approved',approved_snapshot:{...source.report,official_charter_reference:{...ref,url:'https://example.invalid/'}}}});
 assert.equal(unsafe.snapshotOfficialReference,null);
});

test('V70.6 direct PDF binary has A4 page tree and xref',async()=>{
 const pdf=buildRasterPdf([{jpeg:Uint8Array.of(255,216,255,217),width:1240,height:1754}]);
 const bytes=new Uint8Array(await pdf.arrayBuffer()),ascii=new TextDecoder().decode(bytes);
 assert.equal(pdf.type,'application/pdf');assert.match(ascii,/^%PDF-1.4/);assert.match(ascii,/\/MediaBox \[0 0 595.28 841.89\]/);assert.match(ascii,/\/Count 1/);assert.match(ascii,/startxref/);
 const start=Number(ascii.match(/startxref\n(\d+)/)[1]);assert.equal(new TextDecoder().decode(bytes.slice(start,start+4)),'xref');
 assert.throws(()=>buildRasterPdf([]),/عدد صفحات/);
});
test('V70.6 archive uses fresh approved snapshot and avoids another upload for existing file',async()=>{
 const schoolId='00000000-0000-0000-0000-000000000001',linkId='00000000-0000-0000-0000-000000000301',ref='1'.repeat(32),id='00000000-0000-0000-0000-000000000501';
 const calls=[];let path=null;
 const db={rpc:async(name,args)=>{calls.push([name,args]);if(name==='sd_tamkeen_pdf_state_v706')return {data:{snapshot_ref:ref,approved_snapshot:{...source.report,completed:10,completion_rate:22.22},file_path:path}};if(name==='sd_tamkeen_pdf_register_v706'){path=args.p_file_path;return {data:{success:true,file_path:path,existing:false}};}throw Error(name);},storage:{from(bucket){assert.equal(bucket,'sd-live-evidence-pdf');return {upload:async(p,pdf,opts)=>{calls.push(['upload',p]);assert.equal(opts.upsert,false);return {data:{}};}}}}};
 const args={db,schoolId,linkId,source,element:input.element,schoolName:input.schoolName,makeId:()=>id,makePdf:async(report)=>{assert.equal(report.snapshot.completed,10);assert.equal(report.metrics.completed,19);return new Blob(['fixture PDF'],{type:'application/pdf'});}};
 const saved=await archiveApprovedEvidence(args);assert.equal(saved.filePath,schoolId+'/'+linkId+'/'+ref+'/'+id+'.pdf');assert.equal(saved.existing,false);
 const again=await archiveApprovedEvidence(args);assert.equal(again.existing,true);assert.equal(calls.filter(x=>x[0]==='upload').length,1);
});
test('V70.6 missing or denied approved snapshot never triggers storage upload',async()=>{
 const schoolId='00000000-0000-0000-0000-000000000001',linkId='00000000-0000-0000-0000-000000000301';
 const db={rpc:async()=>({error:{message:'Access denied'}}),storage:{from(){throw Error('upload must not run');}}};
 await assert.rejects(()=>archiveApprovedEvidence({db,schoolId,linkId,source}),/Access denied/);
});

test('V70.7 direct teacher proof is explicit, bounded, private and frozen at approval',()=>{
 const live={...source.report,teacher_forwarded_count:3,practice_sample:{...practiceSample,origin:'teacher_account'}};
 const snap={...source.report,teacher_forwarded_count:1,practice_sample:{...practiceSample,origin:'teacher_account'}};
 const report=buildLiveEvidenceReport({...input,source:{...source,report:live},link:{status:'approved',approved_snapshot:snap}});
 assert.equal(report.teacherForwardedCount,3);assert.equal(report.snapshotTeacherForwardedCount,1);
 assert.equal(report.practiceSample.origin,'teacher_account');assert.doesNotMatch(JSON.stringify(report),/PRIVATE_ID|PRIVATE_NOTE/);
 const a=executiveFixture(),b=executiveFixture();renderAchievementReport(a.doc,a.root,report);renderAchievementReport(b.doc,b.root,report,{archived:true});
 assert.match(allText(a.root),/المعلمون الذين أرسلوا شاهد الممارسة مباشرة: 3/);assert.match(allText(b.root),/المعلمون الذين أرسلوا شاهد الممارسة مباشرة: 1/);
 assert.match(allText(a.root),/نموذج إقرار مكتمل أُرسل مباشرة من حساب المعلم في تمكين/);
 assert.match(allText(b.root),/نموذج إقرار مكتمل أُرسل مباشرة من حساب المعلم في تمكين/);
 const proof=a.root.children.find(x=>x.className==='v70-practice-annex');
 assert.ok(proof.children.find(x=>x.className==='v70-official-reference v70-regulatory-additional'),'supplementary reference follows actual practical annex');
 assert.ok(!a.root.children.find(x=>x.className==='v70-official-reference v70-regulatory-additional'));
 for(const raw of [{...live,scope:'teacher'},{...live,teacher_forwarded_count:100},{...live,teacher_forwarded_count:2.5},{...live,teacher_forwarded_count:undefined}]){
  const x=buildLiveEvidenceReport({...input,source:{...source,report:raw}});
  assert.equal(x.teacherForwardedCount,null);assert.notEqual(x.practiceSample?.origin,'teacher_account');
  const unverified=executiveFixture();renderAchievementReport(unverified.doc,unverified.root,x);assert.doesNotMatch(allText(unverified.root),/نموذج إقرار مكتمل أُرسل مباشرة من حساب المعلم/);
 }
});

test('practical link uses only verified service route, identifies teacher proof only when attested and never borrows the live URL for an archive',()=>{
 const route='https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics';
 const link={report_url:route,report_link_verified_at:'2026-12-31T05:00:00Z'};
 const raw={...source.report,teacher_forwarded_count:2,practice_sample:{...practiceSample,origin:'teacher_account'}};
 const render=(r,archived=false)=>{const f=executiveFixture();renderAchievementReport(f.doc,f.root,r,{archived});return f.root.children.find(x=>x.className==='v70-practical-source');};
 const current=buildLiveEvidenceReport({...input,source:{...source,...link,report:raw},link:{status:'approved',approved_snapshot:raw}});
 const a=render(current).children.find(x=>x.tag==='a');assert.equal(a.href,route);assert.equal(a.target,'_blank');assert.equal(a.rel,'noopener noreferrer');assert.match(a.textContent,/عرض نموذج الممارسة الفعلية/);
 assert.match(allText(render(current)),/ليس رابطًا لسجل معلم بعينه/);
 assert.ok(!render(current,true).children.some(x=>x.tag==='a'));
 const stored=buildLiveEvidenceReport({...input,source:{...source,report:raw},link:{status:'approved',approved_snapshot:{...raw,...link}}});
 assert.equal(render(stored,true).children.find(x=>x.tag==='a').href,route);
 assert.match(allText(render(stored,true)),/لا يغيّر نسخة الاعتماد المحفوظة/);
 assert.ok(!render(stored).children.some(x=>x.tag==='a'));
 for(const invalid of [{report_url:route},{...link,report_url:route+'&token=bad'},{...link,report_link_verified_at:'invalid'}]){
   const r=buildLiveEvidenceReport({...input,source:{...source,...invalid,report:raw},link:{status:'approved',approved_snapshot:{...raw,...invalid}}});
   assert.ok(!render(r).children.some(x=>x.tag==='a'));assert.ok(!render(r,true).children.some(x=>x.tag==='a'));
 }
 const noProof=buildLiveEvidenceReport({...input,source:{...source,...link,report:source.report}});
 assert.match(render(noProof).children.find(x=>x.tag==='a').textContent,/فتح خدمة السلوك الوظيفي/);
});

test('archived PDF only creates a Tamkeen annotation for the verified saved service URL',async()=>{
 const route='https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics';
 const page={jpeg:Uint8Array.of(255,216,255,217),width:1240,height:1754,linkRect:[10,10,50,40]};
 const sourceLink={url:route,verifiedAt:'2026-12-31T05:00:00Z',rect:[20,60,90,80]};
 const valid=new TextDecoder().decode(await buildRasterPdf([{...page,sourceLink}]).arrayBuffer());
 assert.ok(valid.includes(route));assert.ok(valid.includes('www.moe.gov.sa'));
 const invalid=new TextDecoder().decode(await buildRasterPdf([{...page,sourceLink:{...sourceLink,url:route+'&token=forbidden'}}]).arrayBuffer());
 assert.doesNotMatch(invalid,/token=forbidden|ibn-roshd\.tamkeen-schools\.com/);assert.ok(invalid.includes('www.moe.gov.sa'));
});


import {openV71EvidenceReport} from '../live-evidence-v70.mjs';
function v71Doc(){
 const doc={nodes:[],defaultView:{},createElement(tag){const listeners={};const n={tag,children:[],textContent:'',style:{},attrs:{},open:false,disabled:false,
   append(child){this.children.push(child);child.parent=this},replaceChildren(){this.children.length=0},
   setAttribute(k,v){this.attrs[k]=v},addEventListener(k,fn){listeners[k]=fn},showModal(){this.open=true},
   close(){this.open=false;listeners.close?.()},remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}};
   doc.nodes.push(n);return n;},getElementById(id){return this.nodes.find(x=>x.id===id)}};
 doc.head=doc.createElement('head');doc.body=doc.createElement('body');return doc;
}
test('V71 official dialog reuses approved executive view, disables missing snapshot, and closes on revoked context',()=>{
 const doc=v71Doc();let allowed=true;
 const pending=buildLiveEvidenceReport({...input,link:{status:'pending'}});
 const dialog=openV71EvidenceReport(doc,pending,{canView:()=>allowed});
 assert.equal(dialog.open,true);assert.match(allText(dialog),/42\.22%/);
 const controls=dialog.children[0].children;
 assert.equal(controls[0].attrs['aria-pressed'],'true');assert.equal(controls[1].disabled,true);
 controls[2].onclick();assert.equal(controls[2].attrs['aria-pressed'],'true');
 allowed=false;controls[0].onclick();assert.equal(dialog.open,false);
 assert.throws(()=>openV71EvidenceReport(doc,pending,{canView:()=>false}),/لم يعد/);
});
test('V71 official dialog uses actual approved snapshot rather than copying live numbers',()=>{
 const doc=v71Doc();const report=buildLiveEvidenceReport({...input,link:{status:'approved',approved_at:'2026-12-29T05:00:00Z',approved_snapshot:{scope:'admin',total_teachers:45,completed:10,completion_rate:22.22}}});
 const dialog=openV71EvidenceReport(doc,report,{canView:()=>true});
 const controls=dialog.children[0].children;
 assert.equal(controls[1].disabled,false);
 controls[1].onclick();assert.match(allText(dialog),/22\.22%/);assert.doesNotMatch(allText(dialog),/42\.22%/);
 controls[0].onclick();assert.match(allText(dialog),/42\.22%/);
});
test('V71 report button checks current school and element, refreshes authorized read-only source and link, and never renders after context changes',async()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const start=html.indexOf('function sdConfirmedEthicsMatch('),end=html.indexOf('async function tamkeenPicker(',start);
 const chunk=html.slice(start,end).replace("import('./live-evidence-v70.mjs?v=71.0.1')",'loadModule()');
 assert.ok(chunk.includes('function sdV71ReportButton'));
 const e={id:'element-1',title:'fixture indicator'},owner={open:true,isConnected:true},school={id:'school-1',name:'fixture school'};
 const m={element_id:e.id,source_id:'source-1',source:{source_id:'source-1',source_type:'ethics_report',title:'fixture',report:{}}};
 const calls=[],rendered=[];let action;let switchSchool=false;
 const db={rpc(name,args){calls.push({name,args});return Promise.resolve({data:name.includes('matches')?[m]:[{source_id:'source-1',source_type:'ethics_report',status:'pending'}]});}};
 const btn=(_parent,_label,handler)=>(action=handler,{disabled:false});
 const node=()=>({setAttribute(){},remove(){this.isConnected=false},isConnected:true});
 const mod={buildLiveEvidenceReport(args){return args},openV71EvidenceReport(_doc,report){rendered.push(report)}};
 const fn=new Function('db','check','node','btn','school','user','editable','publicView','document','loadModule',chunk+';return sdV71ReportButton;')(db,r=>r.data,node,btn,school,{},true,false,{},async()=>{if(switchSchool)school.id='other';return mod;});
 fn({},m,e,'school-1',owner);await action();
 assert.equal(rendered.length,1);assert.equal(rendered[0].link.status,'pending');
 assert.deepEqual(calls.map(c=>c.name),['sd_tamkeen_element_matches_v685','sd_tamkeen_live_links_v685']);
 assert.ok(calls.every(c=>c.args.p_sd_school_id==='school-1'&&c.args.p_element_id==='element-1'));
 switchSchool=true;await action();assert.equal(rendered.length,1);assert.equal(calls.length,2);
});
