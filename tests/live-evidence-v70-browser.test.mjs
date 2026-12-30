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
  if(label==='تقرير الإنجاز / حفظ PDF'){assert.equal(await p.locator('.v70-practice-annex').count(),1);assert.match(text,/نموذج مكتمل/);assert.match(text,/64 \/ 64/);assert.doesNotMatch(text,/PRIVATE_FIXTURE_ID/);}
  else assert.equal(await p.locator('.v70-practice-annex').count(),0);
  await p.emulateMedia({media:'print'});const pdf=await p.pdf({preferCSSPageSize:true,printBackground:true});assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  await p.close();
 }
 await popup.close();
 await executivePopup('تقرير الإنجاز / حفظ PDF','42.22%','22.22%');
 await executivePopup('تقرير الإنجاز وقت الاعتماد','22.22%','42.22%');
 await page.evaluate(async()=>{const {buildLiveEvidenceReport,mountLiveEvidenceReport}=await import('/live-evidence-v70.mjs');const host=document.createElement('section');document.body.append(host);mountLiveEvidenceReport(host,buildLiveEvidenceReport({source:{source_type:'ethics_report',title:'شاهد برابط موثق',report_url:'https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics',report_link_verified_at:'2026-12-30T05:00:00Z'}}),{expanded:true});});
 const verified=page.getByRole('link',{name:'فتح التقرير الأصلي في تمكين'});assert.equal(await verified.getAttribute('href'),'https://ibn-roshd.tamkeen-schools.com/?school=ibn-roshd-jazan&open=ethics');assert.equal(await verified.getAttribute('rel'),'noopener noreferrer');
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
});
