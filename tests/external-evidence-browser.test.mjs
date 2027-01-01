import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'sd-v6816-fixtures-'));
const one=path.join(tmp,'one'),two=path.join(tmp,'two');
await fs.mkdir(path.join(one,'sub'),{recursive:true});await fs.mkdir(two);
const a='تقرير تنفيذ برنامج التطوع وخدمة المجتمع. نتائج أعمال الطلاب.';
await fs.writeFile(path.join(one,'a.txt'),a);await fs.writeFile(path.join(one,'sub','b.txt'),'تطوع الطلاب، محضر تنفيذ البرنامج.');
await fs.writeFile(path.join(two,'copy.txt'),a);await fs.writeFile(path.join(two,'c.txt'),'تقرير آخر عن التطوع والممارسة.');
const routes={'/':{file:path.join(repo,'tests','external-evidence-fixture.html'),type:'text/html; charset=utf-8'},'/external-evidence-v6816.mjs':{file:path.join(repo,'external-evidence-v6816.mjs'),type:'text/javascript; charset=utf-8'},'/live-evidence-v70.mjs':{file:path.join(repo,'live-evidence-v70.mjs'),type:'text/javascript; charset=utf-8'}};
const server=http.createServer(async (req,res)=>{try{const r=routes[new URL(req.url,'http://127.0.0.1').pathname];if(!r){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',r.type);res.end(await fs.readFile(r.file));}catch{res.writeHead(500);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const context=await browser.newContext();
 await context.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')?route.continue():route.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>window.ready);
 const close=page.getByRole('button',{name:'إغلاق',exact:true});assert.equal(await close.isEnabled(),true,'close available after initial loading');
 const input=page.locator('input[webkitdirectory]').first(),add=page.getByRole('button',{name:'إضافة المجلد المحلي'});
 await input.setInputFiles(one);await add.click();
 await page.waitForFunction(()=>window.testTables.sd_external_files.length===2);
 await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(x=>x.textContent==='إضافة المجلد المحلي').disabled);
 await input.setInputFiles(two);await add.click();await page.waitForFunction(()=>window.testTables.sd_external_files.length===4);
 await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(x=>x.textContent==='إضافة المجلد المحلي').disabled);
 assert.equal(await page.evaluate(()=>window.testTables.sd_external_folders.length),2);
 assert.ok(await page.evaluate(()=>window.testTables.sd_external_files.some(f=>f.relative_path==='sub/b.txt')));
 assert.ok(await page.evaluate(()=>window.testTables.sd_external_files.every(f=>f.index_state==='read'&&f.pages[0]?.text)));
 // V68.16.8: the user can review saved files before scoring and even when none match.
 const choicesBefore=page.locator('.bridge-source-title input[type=checkbox]');
 assert.equal(await choicesBefore.count(),3,'saved files visible even before matching');
 const folderOne=page.locator('article.bridge-linked-row').filter({hasText:'one · محلي'});
 await folderOne.getByText('استعراض ملفات المجلد (2)',{exact:true}).click();
 const browse=folderOne.locator('details');
 await browse.getByText('a.txt',{exact:true}).waitFor();
 await browse.getByText('b.txt',{exact:true}).waitFor();
 await browse.getByLabel('البحث في ملفات المجلد').fill('sub/b');
 assert.equal(await browse.locator('article.bridge-sourcecard').count(),1);
 await browse.getByRole('button',{name:'معاينة الملف'}).click();
 const preview=page.locator('dialog[open]').last();
 assert.equal(await preview.getByRole('link',{name:'فتح الملف الأصلي الخاص (الرابط صالح لخمس دقائق)'}).getAttribute('href'),'https://example.com/test');
 await preview.getByRole('button',{name:'إغلاق',exact:true}).click();
 await browse.getByRole('button',{name:'اختيار في قائمة الشواهد'}).click();
 await page.waitForFunction(()=>document.querySelector('.bridge-source-title strong')?.textContent==='b.txt');
 assert.equal(await choicesBefore.count(),1);
 await page.getByLabel('المجلد',{exact:true}).selectOption('');
 await page.getByLabel('البحث داخل النتائج',{exact:true}).fill('');
 assert.equal(await choicesBefore.count(),3);
 console.log('PASS: browse folder, search, preview and review unscored files, preserve selected folder source');

 await page.evaluate(()=>window.matchMode='none');
 await page.getByRole('button',{name:/تحليل محتوى المجلدات|عرض التحليل المحفوظ/}).click();
 await page.getByText('لا توجد شواهد مرشحة أو مساندة وفق المؤشر.',{exact:false}).waitFor();
 assert.equal(await page.locator('[data-kind=excluded]').count(),3,'non-recommended files remain visible for manual review');
 assert.match(await page.locator('.sd-external-summary').textContent(),/تم تحليل: 3/);
 await page.evaluate(()=>(window.matchMode='mixed',window.testTables.sd_external_assessments.length=0));
 await page.getByRole('button',{name:/تحليل محتوى المجلدات|عرض التحليل المحفوظ/}).click();
 await page.locator('[data-kind=direct]').waitFor();
 assert.equal(await page.locator('[data-kind=direct]').count(),1);
 assert.equal(await page.locator('[data-kind=supporting]').count(),1);
 assert.equal(await page.locator('[data-kind=excluded]').count(),1,'excluded file clearly labeled and visible for manual review');
 const stats=await page.evaluate(()=>window.summary());assert.equal(stats.recommended,1);assert.equal(stats.supporting,1);
 const calls=await page.evaluate(()=>window.matchCalls.length);await close.click();await page.locator('dialog[open]').waitFor({state:'detached'});await page.evaluate(()=>window.reopen());await page.locator('[data-kind=direct]').waitFor();assert.equal(await page.evaluate(()=>window.matchCalls.length),calls,'reopening preserves matching results without another model request');

 assert.equal(await page.locator('.bridge-source-title strong').first().evaluate(n=>parseFloat(getComputedStyle(n).fontSize)>=16),true);
 assert.equal(await page.locator('.bridge-sourcecard .bridge-meta').first().evaluate(n=>parseFloat(getComputedStyle(n).fontSize)>=14&&getComputedStyle(n).opacity==='1'),true);
 await page.getByText('الملفات الأخرى للمراجعة اليدوية (1)',{exact:true}).click();
 await page.locator('[data-kind=excluded]').waitFor({state:'detached'});
 await page.getByText('الملفات الأخرى للمراجعة اليدوية (1)',{exact:true}).click();
 await page.locator('[data-kind=excluded]').waitFor();
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.locator('.sd-external-summary').isVisible(),true);
 assert.equal(await page.locator('.bridge-source-title strong').first().evaluate(n=>parseFloat(getComputedStyle(n).fontSize)>=16),true);
 await page.setViewportSize({width:1280,height:900});
 assert.equal(await page.evaluate(()=>window.testTables.sd_evidence.length),0,'no files linked automatically');
 await page.evaluate(()=>(window.matchMode='all',window.testTables.sd_external_assessments.length=0));
 await page.getByRole('button',{name:/تحليل محتوى المجلدات|عرض التحليل المحفوظ/}).click();
 await page.getByRole('status').filter({hasText:'3 مرشح، 0 مساند'}).waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('[data-kind=direct]').length===3);
 const choices=page.locator('.bridge-source-title input[type=checkbox]');
 assert.equal(await choices.count(),3,'identical content from two folders appears only once');
 await choices.nth(0).check();await choices.nth(1).check();
 const link=page.getByRole('button',{name:'اعتماد وربط الشواهد المحددة (خاصة)'});
 await link.click();
 await page.getByText('حدد الشواهد وأكد مراجعتها.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.testTables.sd_evidence.length),0);
 await page.locator('label').filter({hasText:'راجعت محتوى الشواهد المحددة وتأكدت'}).locator('input').check();
 await link.click();await page.waitForFunction(()=>window.testTables.sd_evidence.length===2);
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('.bridge-source-title input')).filter(x=>x.disabled&&x.checked).length===2);
 assert.equal(await page.locator('dialog[open]').count(),1,'picker remains open');
 const remaining=page.locator('.bridge-source-title input:not(:disabled)');
 assert.equal(await remaining.count(),1);await remaining.check();
 await page.locator('label').filter({hasText:'راجعت محتوى الشواهد المحددة وتأكدت'}).locator('input').check();
 await link.click();await page.waitForFunction(()=>window.testTables.sd_evidence.length===3);
 const data=await page.evaluate(()=>({e:window.testTables.sd_evidence,events:window.linkEvents,open:!!document.querySelector('dialog[open]')}));
 assert.deepEqual(data.events,[2,1]);assert.equal(data.e.length,3);assert.ok(data.e.every(e=>!e.is_published&&e.school_id==='school-1'&&e.element_id==='e1'));assert.equal(new Set(data.e.map(e=>e.external_content_sha256)).size,3);assert.equal(data.open,true);assert.deepEqual(errors,[]);
 await fs.rm(path.join(one,'sub','b.txt'));
 const updated=page.locator('input[webkitdirectory]').nth(1);
 await updated.setInputFiles(one);await page.getByRole('button',{name:'تحديث الملفات'}).first().click();
 await page.waitForFunction(()=>window.testTables.sd_external_files.some(f=>f.relative_path==='sub/b.txt'&&!f.present));
 await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(x=>x.textContent==='تحديث الملفات').disabled);
 assert.equal(await page.evaluate(()=>window.testTables.sd_evidence.length),3,'local update does not remove linked records');
 await page.getByRole('button',{name:'أرشفة المجلد'}).first().click();
 await page.waitForFunction(()=>window.testTables.sd_external_folders.some(f=>f.archived));
 assert.equal(await page.evaluate(()=>window.testTables.sd_evidence.length),3,'archive does not remove linked records');
 assert.deepEqual(errors,[]);
 // Regression: large collection, visible status outside the scroll container, pause and resume.
 const many=path.join(tmp,'many');await fs.mkdir(many);
 for(let i=0;i<122;i++)await fs.writeFile(path.join(many,i+'.txt'),'synthetic evidence '+i);
 await input.setInputFiles(many);await add.click();
 await page.waitForFunction(()=>window.testTables.sd_external_files.filter(f=>f.folder_id===window.testTables.sd_external_folders.find(f=>f.name==='many')?.id).length>=5);
 const progress=page.locator('progress');assert.equal(await progress.isVisible(),true);assert.equal(await close.isEnabled(),false,'close protected while importing');
 assert.equal(await page.getByRole('status').evaluate(n=>!n.closest('.bridge-dialogbody')),true);
 await page.getByRole('button',{name:'إيقاف آمن بعد العملية الحالية'}).click();
 await page.getByRole('status').filter({hasText:'توقف الاستيراد بأمان'}).waitFor();
 await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(x=>x.textContent==='إضافة المجلد المحلي').disabled);
 const saved=await page.evaluate(()=>{const f=window.testTables.sd_external_folders.find(f=>f.name==='many');return window.testTables.sd_external_files.filter(x=>x.folder_id===f.id).length});
 assert.ok(saved>=5&&saved<=20);
 const entry=page.locator('article.bridge-linked-row').filter({hasText:'many · محلي'});
 await entry.getByText('استعراض ملفات المجلد ('+saved+')',{exact:true}).click();
 await entry.locator('details article.bridge-sourcecard').first().waitFor();
 assert.equal(await entry.locator('details article.bridge-sourcecard').count(),saved,'incomplete saved files can be reviewed');
 let previous=saved;
 while(previous<122){
  await entry.getByRole('button',{name:'استكمال الدفعة التالية'}).click();
  await page.waitForFunction(n=>{const f=window.testTables.sd_external_folders.find(x=>x.name==='many');return window.testTables.sd_external_files.filter(x=>x.folder_id===f.id).length>n;},previous);
  await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(x=>x.textContent==='إضافة المجلد المحلي').disabled);
  const now=await page.evaluate(()=>{const f=window.testTables.sd_external_folders.find(f=>f.name==='many');return window.testTables.sd_external_files.filter(x=>x.folder_id===f.id).length});
  assert.ok(now-previous<=20,'each continuation indexes at most 20 files');previous=now;
 }
 await page.waitForFunction(()=>!!window.testTables.sd_external_folders.find(f=>f.name==='many').last_sync_at);
 assert.equal(await page.evaluate(()=>window.testTables.sd_external_folders.filter(f=>f.name==='many').length),1);
 assert.equal(await close.isEnabled(),true,'close restored on desktop after successful resume');
 const a=await page.evaluate(()=>window.summaryAnalyze());assert.equal(a.analyzed,20);assert.ok(a.remaining>0);
 const b=await page.evaluate(()=>window.summaryAnalyze());assert.equal(b.analyzed,40);assert.equal(b.remaining,a.remaining-20);
 const beforePartial=await page.evaluate(()=>window.testTables.sd_external_assessments.slice());
 await page.evaluate(()=>window.failMatchCall=window.matchCalls.length+2);
 const partial=await page.evaluate(()=>window.summaryAnalyze());assert.equal(partial.analyzed,55);assert.ok(partial.error.includes('synthetic'));assert.equal(partial.remaining,b.remaining-15);
 await page.evaluate(()=>window.failMatchCall=null);
 const recovered=await page.evaluate(()=>window.summaryAnalyze());assert.equal(recovered.analyzed,75);assert.equal(recovered.error,null);
 // Isolate the new regression scenario from the existing source-hub fixture.
 await page.evaluate(saved=>window.testTables.sd_external_assessments.splice(0,window.testTables.sd_external_assessments.length,...saved),beforePartial);
 assert.ok(await page.evaluate(()=>window.matchCalls.every(x=>x<=15)));
 await page.setViewportSize({width:390,height:844});
 assert.equal(await close.isVisible(),true,'close visible on mobile');assert.equal(await close.isEnabled(),true,'close enabled on mobile');
 await close.click();await page.locator('dialog[open]').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>window.testTables.sd_evidence.length),3,'closing preserves previously linked evidence');
 // Exercise the actual source hub code with controlled metadata and indexed files.
 const html=await fs.readFile(path.join(repo,'index.html'),'utf8');const helpers=html.slice(html.indexOf('function sdConfirmedEthicsMatch('),html.indexOf('async function tamkeenPicker('));const hubSource=helpers+html.slice(html.indexOf('function sdAllSourcesDialog('),html.indexOf('async function sdManualDialog('));
 await page.evaluate(source=>{
  const factory=new Function(source+`
  function node(tag,text,parent){const n=document.createElement(tag);if(text!=null)n.textContent=text;parent?.append(n);return n;}
  function btn(parent,text,action){const n=node('button',text,parent);n.type='button';n.onclick=action;return n;}
  const db=window.testDB,user={id:'u1'},editable=true,publicView=false,school={id:'school-1',slug:'sample',name:'مدرسة اختبار'},sdEvidenceSnapshot=null;
  let sdEvidenceReturn,sdEvidenceHub,cache=null;
  function sdActiveEvidenceHub(e,id){return sdEvidenceHub?.dialog.open?sdEvidenceHub:null;}
  function sdAIPeek(){return cache;}
  async function sdAIRequest(e,id){return cache={recommendations:[{source_kind:'plan'},{source_kind:'plan'},{source_kind:'tamkeen'}],manual_count:1};}
  function sdAIStatusText(){return 'تم تحليل المصادر الوصفية فقط';}
  function bridgeCandidates(){return [{level:2},{level:1}];}
  function sdManualReference(){return {links:1};}
  function sdExternalFoldersEnabled(){return true;}
  function sdRestoreEvidence(){} function $(){return null;} function edit(){} function bridgeDialog(){} function tamkeenPicker(){} function sdManualDialog(){}
  function sdOpenExternalEvidence(){return window.reopen();}
  return sdAllSourcesDialog;
  `);
  factory()(window.testElement,{allowed:true,sources:[]},'school-1',{title:'التطوع'});
 },hubSource);
 const hub=page.getByRole('dialog',{name:'اختيار شواهد من جميع المصادر'});
 await hub.getByText('2 مرشح وصفي للمراجعة',{exact:true}).waitFor();
 await hub.getByText('1 مرشح وصفي للمراجعة',{exact:true}).waitFor();
 await hub.getByText('1 رابط مطابق للعنوان — للمراجعة فقط',{exact:true}).waitFor();
 await hub.getByText('60 شاهد مرشح من المحتوى',{exact:true}).waitFor();
 assert.equal(await hub.locator('.bridge-suggestion').count(),3,'only real candidates have yellow labels; guide links are labeled unverified');
 assert.equal(await page.evaluate(()=>window.testTables.sd_evidence.length),3,'the source overview never approves automatically');
 await hub.getByRole('button',{name:'إنهاء',exact:true}).click();
 assert.deepEqual(errors,[]);
 // Regression: saved Tamkeen live match must remain visible even with no AI result,
 // and a different element, invalid report or inaccessible report must not be advertised.
 const pickerSource=html.slice(html.indexOf('async function tamkeenPicker('),html.indexOf('function bridgeDialog('));
 await page.evaluate(source=>{
  const factory=new Function(source+`
  function node(tag,text,parent){const n=document.createElement(tag);if(text!=null)n.textContent=text;parent?.append(n);return n;}
  function btn(parent,text,action){const n=node('button',text,parent);n.type='button';n.onclick=action;return n;}
  const user={id:'u1'},editable=true,publicView=false,school={id:'school-1',slug:'sample',name:'مدرسة اختبار'},sdEvidenceSnapshot=null;
  const element={id:'ethics-1',title:'تنشر المدرسة قواعد السلوك الوظيفي وأخلاقيات مهنة التعليم',details:'ورش عمل دورية ومتابعة الإقرارات',standard_id:'s1'};
  const report={scope:'admin',cycle:'first-cycle',live_source:true,total_teachers:5,completed:2,in_progress:1,remaining:3,not_started:2,completion_rate:40,generated_at:'2026-01-01T00:00:00Z'};
  const match={element_id:element.id,source_id:'ethics-source',match_type:'direct',evidence_kind:'supporting',can_nominate:true,match_reason:'مطابقة معتمدة للعنصر',source:{source_id:'ethics-source',source_type:'ethics_report',title:'تقرير ميثاق أخلاقيات مهنة التعليم',report}};
  let sdEvidenceReturn,sdEvidenceHub,cache=null;const state=window.ethicsTest={links:[],nominateCalls:0,approveCalls:0,failAI:false,failLive:false};
  const ret=data=>({data,error:null});
  const db={rpc:async (name,args)=>{
   if(args.p_sd_school_id!=='school-1')throw Error('wrong school');
   if(name==='sd_tamkeen_element_matches_v685'){if(state.failLive)return {error:{message:'unavailable'}};return ret([match,{...match,element_id:'other'},{...match,source_id:'bad',source:{...match.source,source_id:'bad',report:{...report,scope:'teacher'}}}]);}
   if(name==='sd_tamkeen_live_links_v685')return ret(state.links);
   if(name==='sd_tamkeen_dashboard_v684')return ret({can_approve:true,sources:[],links:[]});
   if(name==='sd_tamkeen_element_details_v684')return ret({...element,element_id:element.id});
   if(name==='sd_tamkeen_nominate_live_v685'){state.nominateCalls++;if(args.p_element_id!==element.id||args.p_source_id!==match.source_id)throw Error('wrong target');if(!state.links.length)state.links.push({id:'link-1',source_id:match.source_id,source_type:'ethics_report',status:'pending'});return ret({success:true});}
   if(name==='sd_tamkeen_review_snapshot_v685'){state.approveCalls++;if(args.p_link_id!=='link-1')throw Error('wrong link');state.links[0].status='approved';state.links[0].approved_snapshot=report;return ret({success:true});}
   throw Error('unexpected RPC '+name);
  }};
  function check(r){if(r.error)throw Error(r.error.message);return r.data;}
  function sdActiveEvidenceHub(e,id){return sdEvidenceHub?.dialog.open?sdEvidenceHub:null;}
  function sdAIPeek(){return cache;}
  async function sdAIRequest(){if(state.failAI)throw Error('AI offline');return cache={recommendations:[{source_kind:'plan',source_key:'plan-1'}],manual_count:1};}
  function sdAIStatusText(){return 'تم تحليل المصادر الوصفية فقط';}
  function sdAIMatch(){return {level:0,gate:{allowed:false},ai:false};}
  async function bridgeLoad(){return {allowed:true,sources:[]};}
  function bridgeCandidates(){return [{level:2}];}
  function sdManualReference(){return {links:1};}
  function sdExternalFoldersEnabled(){return false;}
  function sdRestoreEvidence(){} function $(){return null;} function edit(){} function bridgeDialog(){} function sdManualDialog(){}
  function sdSourceBackLabel(){return 'رجوع للمصادر';} async function sdRefreshEvidence(e,id,msg){sdEvidenceHub?.notice(msg);}
  window.openEthics=()=>sdAllSourcesDialog(element,{allowed:true,sources:[]},school.id,{title:'السلوك الوظيفي'});
  window.openEthics();`);
  factory();
 },hubSource+pickerSource);
 const ethicsHub=page.getByRole('dialog',{name:'اختيار شواهد من جميع المصادر'});
 await ethicsHub.getByText('1 تقرير حي مطابق — شاهد مساند للمراجعة',{exact:true}).waitFor();
 assert.equal(await ethicsHub.locator('[data-live-report=ethics]').count(),1);
 await ethicsHub.getByText('40%',{exact:true}).waitFor();
 await ethicsHub.getByText('1 مرشح وصفي للمراجعة',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.ethicsTest.nominateCalls),0);
 const tamkeen=ethicsHub.locator('section').filter({has:page.getByRole('heading',{name:'تمكين معلم',exact:true})});
 await tamkeen.getByRole('button',{name:'عرض تقرير الإنجاز المتكامل',exact:true}).click();
 const v71=page.getByRole('dialog',{name:'تقرير الشاهد المتكامل V71'});
 await v71.waitFor();
 await v71.getByText('مدرسة اختبار',{exact:true}).waitFor();
 assert.equal(await v71.getByRole('button',{name:'نسخة وقت الاعتماد',exact:true}).isEnabled(),false);
 await v71.getByRole('button',{name:'التفاصيل الداخلية',exact:true}).click();
 await v71.getByRole('button',{name:'التقرير الحي',exact:true}).click();
 await page.setViewportSize({width:390,height:844});
 assert.equal(await v71.evaluate(el=>el.scrollWidth<=el.clientWidth+2),true,'report dialog fits mobile viewport');
 await v71.getByRole('button',{name:'إغلاق التقرير',exact:true}).click();
 await page.setViewportSize({width:1200,height:850});
 assert.equal(await page.evaluate(()=>window.ethicsTest.approveCalls),0,'report viewing must never approve');
 await tamkeen.getByRole('button',{name:'اختيار الشواهد'}).click();
 const livePicker=page.locator('dialog[open]').filter({has:page.getByRole('heading',{name:'شواهد تمكين الإلكترونية'})});
 await livePicker.getByText('نسبة الاستكمال: 40%',{exact:true}).waitFor();
 await livePicker.getByRole('button',{name:'اعتماد وربط التقرير بالشواهد',exact:true}).click();
 await ethicsHub.getByText('تم اعتماد تقرير السلوك الوظيفي وربطه بالشواهد وحفظ إحصاءات وقت الاعتماد.',{exact:true}).waitFor();
 const savedLive=await page.evaluate(()=>window.ethicsTest);assert.equal(savedLive.nominateCalls,1);assert.equal(savedLive.approveCalls,1);assert.equal(savedLive.links[0].approved_snapshot.completion_rate,40);
 await tamkeen.getByRole('button',{name:'اختيار الشواهد'}).click();
 await livePicker.getByText('إحصاءات التقرير المحفوظة وقت الاعتماد',{exact:true}).waitFor();
 assert.equal(await livePicker.getByRole('button',{name:'اعتماد وربط التقرير بالشواهد',exact:true}).count(),0,'no duplicate approval');
 await livePicker.getByRole('button',{name:'عرض تقرير الإنجاز المتكامل',exact:true}).click();
 await v71.waitFor();
 assert.equal(await v71.getByRole('button',{name:'نسخة وقت الاعتماد',exact:true}).isEnabled(),true);
 await v71.getByRole('button',{name:'نسخة وقت الاعتماد',exact:true}).click();
 await v71.getByText('حالة النسخة: معتمدة ومحفوظة',{exact:true}).waitFor();
 await v71.getByRole('button',{name:'إغلاق التقرير',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.ethicsTest.approveCalls),1,'opening saved snapshot must not approve again');
 await livePicker.getByRole('button',{name:'رجوع للمصادر',exact:true}).click();
 await ethicsHub.getByRole('button',{name:'إنهاء',exact:true}).click();
 await page.evaluate(()=>{window.ethicsTest.failAI=true;window.openEthics();});
 await ethicsHub.getByText('1 تقرير حي مطابق — شاهد مساند للمراجعة',{exact:true}).waitFor();
 await ethicsHub.getByText('تعذر تحليل الخطة وتمكين الآن؛ يمكن متابعة المصادر الأخرى.',{exact:true}).waitFor();
 await ethicsHub.getByRole('button',{name:'إنهاء',exact:true}).click();
 await page.evaluate(()=>{window.ethicsTest.failLive=true;window.openEthics();});
 await ethicsHub.getByText('تعذر التحقق من التقرير الحي الآن؛ يمكن إعادة المحاولة دون التأثير على بقية المصادر.',{exact:true}).waitFor();
 assert.equal(await ethicsHub.locator('[data-live-report=ethics]').count(),0);
 await ethicsHub.getByRole('button',{name:'إنهاء',exact:true}).click();
 assert.deepEqual(errors,[]);
 console.log('PASS: saved ethics match and report visible without AI recommendation; verified approve/link/snapshot, no automatic or duplicate approval, scoped filtering and independent errors.');
 console.log('PASS: actual hub auto-analysis identifies sources by real metadata/cached content results, without automatic approval.');
 assert.deepEqual(errors,[]);
 console.log('PASS: large local folder (122 files), visible progress, safe pause, resume without duplicating saved files');
 console.log('PASS: upload 2 folders/4 files, subfolders, text indexing, deduplication, review, link 2+1 without closing, update and archive preserve 3 linked records; backend mocked.');
}finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true});}
