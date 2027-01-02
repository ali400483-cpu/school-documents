// Browser smoke test with synthetic data and the existing application stylesheet.
// No production credentials, no network API calls or real school records.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../../',import.meta.url));
const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
const css=[...index.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(x=>x[1]).join('\n');
const html='<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body style="background:#f3f8f7"><dialog id="d" class="bridge-picker"><div class="bridge-dialoghead"><h2>معاينة ربط الشاهد بالبرنامج — قراءة فقط</h2></div><div class="bridge-dialogbody"><p>بيانات اصطناعية</p><div id="root"></div></div></dialog><script type="module">'+
`import {renderPlanReview} from './v72-plan-review.mjs';
const d=document.getElementById('d');d.showModal();
const v=renderPlanReview(document,document.getElementById('root'),{reference:'9.2',title:'تشرك المدرسة الأسرة في تعلم أبنائهم وتحسين أدائهم بانتظام',details:'تقرير دوري عن التقدم في التعلم، وقنوات تواصل ومتابعة أثر المشاركة. مثال اصطناعي للتجربة فقط.',programs:[{programId:'a',title:'برنامج مشاركة الأسرة (مثال)',state:'review_candidate',verifiedLegacySources:1}],unresolvedLegacyLinks:0,existingDocuments:[{id:'x',title:'وثيقة تجريبية',kind:'document_record'}],external:[{id:'y',title:'تقرير تجريبي',kind:'external_supporting',indexState:'partial',folderId:'f1',folderName:'مجلد تجريبي',source:'drive',reason:'سبب محفوظ تجريبي'},{id:'z',title:'وثيقة لم تحلل',kind:'external_pending',indexState:'read',folderId:'f1',folderName:'مجلد تجريبي',source:'drive'}],coverage:{files:12,full:6,partial:6,analyzed:4,eligible:12,remaining:8,incompleteFolders:1,unreadable:0}});
v.programSelect.value='a';v.programSelect.onchange();v.search.value='تقرير تجريبي';v.search.oninput();v.list.querySelector('button').click();
requestAnimationFrame(()=>{const b=d.getBoundingClientRect();const body=d.querySelector('.bridge-dialogbody');
 const pass=b.left>=-1&&b.right<=innerWidth+1&&body.scrollWidth<=body.clientWidth+2&&body.textContent.includes('لم يتم حفظ')&&body.textContent.includes('القراءة جزئية')&&document.querySelectorAll('select').length===3&&v.list.querySelectorAll('article').length===1&&v.list.textContent.includes('سبب محفوظ تجريبي');
 document.body.dataset.fixture=pass?'pass':'fail';document.body.dataset.viewport=String(innerWidth);});
</script></body></html>`;
const file=path.join(root,'.v72-review-fixture-'+process.pid+'.html');fs.writeFileSync(file,html);
try{
 for(const [name,width,height] of [['desktop',1366,900],['narrow',430,880]]){
  const r=spawnSync(process.env.CHROME_BIN||'google-chrome',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--allow-file-access-from-files','--disable-background-networking','--window-size='+width+','+height,'--virtual-time-budget=5000','--dump-dom',pathToFileURL(file).href],{encoding:'utf8',timeout:30000,maxBuffer:4e6});
  if(r.status!==0||!r.stdout?.includes('data-fixture="pass"'))throw Error('browser fixture failed '+name+' '+(r.error?.message||'')+' '+r.stderr?.slice(-500));
  console.log('V72_REVIEW_BROWSER_PASS '+name+' viewport '+(r.stdout.match(/data-viewport="(\d+)"/)?.[1]||'?'));
 }
}finally{fs.rmSync(file,{force:true});}
