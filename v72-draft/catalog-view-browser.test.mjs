import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const home=new URL('./',import.meta.url);
const html=`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body>
<script type="module">
import {openV72Catalog} from '/catalog-view.mjs';
const schoolId='11111111-1111-4111-8111-111111111111',indicator='22222222-2222-4222-8222-222222222222';
const from='2026-12-01',to='2027-01-01',key='observed:'+indicator;
let fail=false;
window.deny=()=>{fail=true;};
const payload={version:'V72-features-draft-1',catalog:{version:'V72-catalog-draft-1',school_id:schoolId,from,to,generated_at:'2027-01-01T18:00:00Z',sources:[
{source_type:'classroom_visit_report',confirmed_count:8,review_count:14},{source_type:'preparation_report',confirmed_count:0,review_count:12},{source_type:'weekly_plan_report',confirmed_count:0,review_count:5},{source_type:'professional_development_report',confirmed_count:0,review_count:0}]},features:[
{source_type:'classroom_visit_report',feature_key:key,label:'استخدام أساليب التقويم',basis:'observed_indicator',records_count:4}]};
openV72Catalog(document,{db:{rpc:async(name,args)=>{if(fail)return {error:new Error('denied')};if(name!=='sd_tamkeen_report_features_v72'||args.p_sd_school_id!==schoolId||args.p_from!==from||args.p_to!==to)throw Error('scope');return {data:payload};}},schoolId,schoolName:'مدرسة تجريبية',from,to,element:{id:indicator,school_id:schoolId,is_active:true,title:'تقويم التعلم',details:'تفاصيل وأمثلة للتقويم البنائي'},canView:()=>true,requestAnalysis:async({schoolId:id,elementId})=>{if(id!==schoolId||elementId!==indicator)throw Error('scope');return {version:'V72-match-draft-1',results:[{source_type:'classroom_visit_report',kind:'supporting',reason:'توجد صلة بأساليب التقويم',feature_keys:[key],missing:['يلزم مراجعة الأثر']}]};}});
</script></body></html>`;
async function withPage(fn,viewport){
 const server=createServer(async(req,res)=>{try{if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;}if(!['/catalog-view.mjs','/features.mjs','/catalog.mjs'].includes(req.url)){res.statusCode=404;res.end();return;}res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end(await readFile(new URL(req.url.slice(1),home)));}catch{res.statusCode=500;res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage({viewport});await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('[data-source-type]').first().waitFor();await fn(page);}finally{await browser.close();await new Promise(r=>server.close(r));}
}
test('desktop catalog shows all services, actual features and human-review match',async()=>withPage(async page=>{
 assert.equal(await page.locator('[data-source-type]').count(),7);
 assert.equal(await page.locator('[data-source-type="classroom_visit_report"]').innerText().then(x=>x.includes('السجلات المؤكدة: 8')),true);
 await page.getByText('عرض تفاصيل المحتوى (1)',{exact:true}).click();
 assert.equal(await page.getByText('استخدام أساليب التقويم — 4 سجل',{exact:false}).isVisible(),true);
 await page.getByRole('button',{name:'ترشيح وفق المؤشر',exact:true}).click();
 await page.getByText('شاهد مساند يحتاج مراجعة',{exact:true}).waitFor();
 assert.equal(await page.getByText('يحتاج: يلزم مراجعة الأثر',{exact:true}).isVisible(),true);
 assert.equal(await page.getByRole('button',{name:/اعتماد|ربط الشاهد/}).count(),0);
 await page.evaluate(()=>window.deny());await page.getByRole('button',{name:'تحديث الآن',exact:true}).click();
 await page.getByText('تعذر قراءة التقارير لهذا الحساب والمدرسة والفترة.',{exact:true}).waitFor();
 assert.equal(await page.locator('[data-source-type]').count(),0);
},{width:1280,height:820}));
test('mobile catalog has no horizontal overflow',async()=>withPage(async page=>{
 const fits=await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+2);
 assert.equal(fits,true);assert.equal(await page.locator('[data-source-type]').count(),7);
},{width:390,height:844}));
