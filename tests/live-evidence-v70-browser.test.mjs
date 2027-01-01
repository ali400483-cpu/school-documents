import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const root=new URL('../',import.meta.url);
const routes={'/tests/live-evidence-v70-fixture.html':'text/html; charset=utf-8','/live-evidence-v70.mjs':'text/javascript; charset=utf-8'};

test('report renders on desktop and mobile, opens print preview with live and archived values',async()=>{
 const server=createServer(async(req,res)=>{try{const type=routes[req.url];if(!type){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':type});res.end(await readFile(fileURLToPath(new URL('.'+req.url,root))));}catch{res.writeHead(500);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1100,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tests/live-evidence-v70-fixture.html`);
 const report=page.locator('.v70-report');await report.waitFor();assert.match(await report.innerText(),/42\.22%/);assert.match(await report.innerText(),/22\.22%/);assert.match(await report.innerText(),/لم يزوّد المصدر/);assert.match(await report.innerText(),/تقرير المتابعة الإدارية/);assert.match(await report.innerText(),/لا تُنقل درجات/);
 await page.setViewportSize({width:375,height:800});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'no mobile horizontal scroll');
 const popupPromise=page.waitForEvent('popup');await page.getByRole('button',{name:'طباعة التفاصيل الداخلية'}).click();const popup=await popupPromise;await popup.getByRole('heading',{name:'تقرير السلوك الوظيفي'}).waitFor();assert.match(await popup.locator('main').innerText(),/42\.22%/);assert.match(await popup.locator('main').innerText(),/22\.22%/);assert.equal(await popup.evaluate(()=>window.opener),null);assert.deepEqual(errors,[]);
 await popup.emulateMedia({media:'print'});
 assert.equal(await popup.getByRole('button',{name:'طباعة / حفظ PDF'}).isVisible(),false);
 const context=popup.locator('.v70-context'),metrics=popup.locator('.v70-metrics').first();
 assert.equal(await context.evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),2);
 assert.equal(await metrics.evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),3);
 const pdf=await popup.pdf({preferCSSPageSize:true,printBackground:true});
 assert.equal(pdf.subarray(0,5).toString(),'%PDF-');assert.ok(pdf.length>1000);
 async function executivePopup(label,percentage,excluded){
  const wait=page.waitForEvent('popup');await page.getByRole('button',{name:label,exact:true}).click();const p=await wait;
  await p.locator('.v70-executive').waitFor();const text=await p.locator('main').innerText();
  assert.ok(text.includes(percentage));assert.ok(!text.includes(excluded));assert.doesNotMatch(text,/صلة الشاهد بالعنصر|متطلبات الاستكمال|لم يزوّد المصدر|لا تتوافر نسخة اعتماد/);
  assert.equal(await p.locator('.v70-exec-school').first().innerText(),'مدرسة تجريبية');
  assert.match(text,/لا تمثل نسبة تحقق المؤشر ولا تقييم الخطة التشغيلية/);
  if(label==='تقرير الإنجاز / حفظ PDF') {assert.match(text,/قراءة حية مستقلة/);assert.match(text,/آخر قراءة من المصدر/);}
  else {assert.match(text,/حالة النسخة: معتمدة ومحفوظة/);assert.doesNotMatch(text,/آخر قراءة من المصدر/);}
  await p.setViewportSize({width:375,height:800});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no executive mobile horizontal scroll');
  if(label==='تقرير الإنجاز / حفظ PDF'){assert.equal(await p.locator('.v70-practice-annex').count(),1);assert.match(text,/نموذج مكتمل/);assert.match(text,/64 \/ 64/);assert.doesNotMatch(text,/PRIVATE_FIXTURE_ID/);assert.match(text,/نموذج إقرار مكتمل أُرسل مباشرة من حساب المعلم في تمكين/);assert.equal(await p.locator('.v70-practice-annex .v70-regulatory-additional').count(),1);}
  else {assert.equal(await p.locator('.v70-practice-annex').count(),0);assert.match(text,/لا يتوفر نموذج ممارسة موثّق محفوظ في هذه النسخة/);assert.equal(await p.locator('.v70-regulatory-additional').count(),0);}
  await p.emulateMedia({media:'print'});const pdf=await p.pdf({preferCSSPageSize:true,printBackground:true});assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  const pageCount=(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length;
  assert.equal(pageCount,label==='تقرير الإنجاز / حفظ PDF'?2:1,'one main A4 page and a separate annex only when supplied');
  await p.close();
 }
 await popup.close();
 await executivePopup('تقرير الإنجاز / حفظ PDF','42.22%','22.22%');
 await executivePopup('تقرير الإنجاز وقت الاعتماد','22.22%','42.22%');
 const direct=await page.evaluate(async()=>{
  const {buildLiveEvidenceReport,generateApprovedEvidencePdf}=await import('/live-evidence-v70.mjs');
  const practice={schema_version:1,kind:'redacted_completed_acknowledgement',cycle:'first-cycle',read_domains:8,answered_items:64,acknowledgement_recorded:true,submission_recorded:true};
  const raw={scope:'admin',cycle:'first-cycle',total_teachers:45,completed:19,in_progress:3,not_started:23,remaining:26,completion_rate:42.22,generated_at:'2026-12-30T05:00:00Z',practice_sample:practice};
  const report=buildLiveEvidenceReport({schoolName:'مدارس اختبار',source:{source_type:'ethics_report',title:'ميثاق التعليم والسلوك الوظيفي',report:raw},link:{status:'approved',approved_snapshot:raw,reviewed_at:'2026-12-30T05:00:00Z'}});
  const pdf=await generateApprovedEvidencePdf(report);
  const bytes=new Uint8Array(await pdf.arrayBuffer()),text=new TextDecoder().decode(bytes);
  return {type:pdf.type,size:pdf.size,pages:text.includes('/Count 2'),header:text.slice(0,8),xref:text.includes('startxref')};
 });
 assert.equal(direct.type,'application/pdf');assert.equal(direct.header,'%PDF-1.4');assert.ok(direct.size>10000);assert.equal(direct.pages,true);assert.equal(direct.xref,true);
 await page.evaluate(async()=>{const {buildLiveEvidenceReport,mountLiveEvidenceReport}=await import('/live-evidence-v70.mjs');const host=document.createElement('section');document.body.append(host);mountLiveEvidenceReport(host,buildLiveEvidenceReport({source:{source_type:'ethics_report',title:'شاهد برابط موثق',report_url:'https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics',report_link_verified_at:'2026-12-30T05:00:00Z'}}),{expanded:true});});
 const verified=page.getByRole('link',{name:'فتح التقرير الأصلي في تمكين'});assert.equal(await verified.getAttribute('href'),'https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics');assert.equal(await verified.getAttribute('rel'),'noopener noreferrer');
 await page.evaluate(async()=>{
  const {buildLiveEvidenceReport,renderAchievementReport}=await import('/live-evidence-v70.mjs');
  const host=document.createElement('section');host.id='practical-link-fixture';document.body.append(host);
  const raw={scope:'admin',cycle:'first-cycle',total_teachers:3,completed:2,teacher_forwarded_count:1,practice_sample:{schema_version:1,kind:'redacted_completed_acknowledgement',cycle:'first-cycle',read_domains:8,answered_items:64,acknowledgement_recorded:true,submission_recorded:true,origin:'teacher_account'}};
  const r=buildLiveEvidenceReport({schoolName:'مدرسة تجريبية',source:{source_type:'ethics_report',title:'نموذج ممارسة',report:raw,report_url:'https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics',report_link_verified_at:'2026-12-30T05:00:00Z'}});
  renderAchievementReport(document,host,r);
 });
 const teacherLink=page.locator('#practical-link-fixture').getByRole('link',{name:'عرض نموذج الممارسة الفعلية في تمكين'});
 assert.equal(await teacherLink.getAttribute('href'),'https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics');assert.equal(await teacherLink.getAttribute('rel'),'noopener noreferrer');
 assert.match(await page.locator('#practical-link-fixture').innerText(),/ليس رابطًا لسجل معلم بعينه/);
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
});

