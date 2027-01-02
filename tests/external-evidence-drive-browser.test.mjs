import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {fileURLToPath} from 'node:url';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'sd-drive-test-'));
const local=path.join(tmp,'local');await fs.mkdir(local);
const root='rootfolder123456',nested='subfolder123456',scope='https://www.googleapis.com/auth/drive.readonly';
const content={
 drivefile000001:'سجل تنفيذ برنامج تطوع تجريبي — بيانات اصطناعية',
 drivefile000002:'محضر تجريبي لنشاط خدمة المجتمع',
 drivefile000003:'تقرير تجريبي مستقل للمجلد الفرعي'
};
await fs.writeFile(path.join(local,'duplicate.txt'),content.drivefile000001);
const folder=(id,name)=>({id,name,mimeType:'application/vnd.google-apps.folder',trashed:false});
const file=(id,name)=>({id,name,mimeType:'text/plain',size:String(Buffer.byteLength(content[id])),modifiedTime:'2026-01-01T00:00:00Z'});
const routes={'/':'tests/external-evidence-fixture.html','/external-evidence-v6816.mjs':'external-evidence-v6816.mjs'};
const server=http.createServer(async(req,res)=>{try{const p=routes[new URL(req.url,'http://127.0.0.1').pathname];if(!p){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',p.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8');res.end(await fs.readFile(path.join(repo,p)));}catch{res.writeHead(500);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const context=await browser.newContext();
 // Test-only OAuth and API fixtures; never contact Google or store real tokens.
 await context.addInitScript(({scope})=>{
  window.denyOAuth=true;window.oauthMode='normal';window.oauthRequests=[];
  window.google={accounts:{oauth2:{
   initTokenClient(opts){window.oauthRequests.push({scope:opts.scope,client_id:opts.client_id,include_granted_scopes:opts.include_granted_scopes});return {requestAccessToken(){if(window.oauthMode==='silent')return;if(window.oauthMode==='closed'){queueMicrotask(()=>opts.error_callback({type:'popup_closed'}));return;}if(window.oauthMode==='scope'){queueMicrotask(()=>opts.callback({error:'invalid_scope'}));return;}queueMicrotask(()=>opts.callback(window.denyOAuth?{error:'access_denied'}:{access_token:'synthetic-drive-token',scope}));}};},
   hasGrantedAllScopes:(r,s)=>r.scope===s
  }}};
 },{scope});
 const requests=[],violations=[];let removed=false;
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.hostname==='127.0.0.1')return route.continue();
  if(url.hostname!=='www.googleapis.com'||!url.pathname.startsWith('/drive/v3/'))return route.abort();
  const h=req.headers(),headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization','access-control-allow-methods':'GET, OPTIONS'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers,body:''});
  requests.push({path:url.pathname,page:url.searchParams.get('pageToken'),q:url.searchParams.get('q')});
  if(req.method()!=='GET'||h.authorization!=='Bearer synthetic-drive-token'){violations.push(req.method());return route.fulfill({status:403,headers,body:'denied'});}
  const json=data=>route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(data)});
  if(url.pathname==='/drive/v3/files/'+root)return json(folder(root,'root'));
  if(url.pathname==='/drive/v3/files'){
   const q=url.searchParams.get('q')||'';
   if(q.includes(root)){
    if(url.searchParams.get('pageToken')==='p2')return json({files:[file('drivefile000002','second.txt'),{id:'unsupported0001',name:'skip.exe',mimeType:'application/octet-stream',size:'12'}]});
    return json({nextPageToken:'p2',files:[folder(nested,'sub'),...(removed?[]:[file('drivefile000001','first.txt')])]});
   }
   if(q.includes(nested))return json({files:[file('drivefile000003','nested.txt')]});
  }
  const id=url.pathname.split('/').at(-1);
  if(content[id]&&url.searchParams.get('alt')==='media')return route.fulfill({status:200,headers,contentType:'text/plain; charset=utf-8',body:content[id]});
  violations.push(url.pathname);return route.fulfill({status:404,headers,body:'not found'});
 });
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>window.ready);
 await page.getByText('إضافة مجلد Google Drive',{exact:true}).click();
 await page.getByLabel('اسم المجلد',{exact:true}).fill('Drive QA');
 await page.getByPlaceholder('https://drive.google.com/drive/folders/…').fill('https://drive.google.com/drive/folders/'+root);
 await page.getByPlaceholder('…apps.googleusercontent.com').fill('synthetic-client.apps.googleusercontent.com');
 const add=page.getByRole('button',{name:'إضافة وربط المجلد',exact:true});
 await page.clock.install();
 await page.evaluate(()=>window.oauthMode='silent');await add.click();await page.getByRole('status').filter({hasText:'بانتظار موافقتك'}).waitFor();
 await page.clock.fastForward(91000);await page.getByRole('status').filter({hasText:'انتهت مهلة تفويض Google'}).waitFor();
 assert.equal(await add.isEnabled(),true,'silent OAuth must release controls');
 await page.evaluate(()=>window.oauthMode='closed');await add.click();await page.getByRole('status').filter({hasText:'أُغلقت نافذة تفويض Google'}).waitFor();
 assert.equal(await add.isEnabled(),true);
 await page.evaluate(()=>window.oauthMode='scope');await add.click();await page.getByRole('status').filter({hasText:'drive.readonly'}).waitFor();
 assert.equal(await add.isEnabled(),true);
 await page.evaluate(()=>window.oauthMode='normal');await add.click();await page.getByRole('status').filter({hasText:'لم تُمنح صلاحية قراءة Drive'}).waitFor();
 assert.equal(requests.length,0);assert.equal(await page.evaluate(()=>window.testTables.sd_external_folders.length),0);
 await page.evaluate(()=>window.denyOAuth=false);await add.click();
 await page.waitForFunction(()=>window.testTables.sd_external_folders[0]?.last_sync_at);
 assert.equal(await page.evaluate(()=>window.testTables.sd_external_files.length),3);
 assert.equal(await page.evaluate(()=>window.testTables.sd_external_files.every(f=>f.index_state==='read'&&f.pages[0].text)),true);
 assert.equal(await page.evaluate(()=>window.testTables.sd_external_files.some(f=>f.relative_path==='sub/nested.txt')),true);
 assert.ok(requests.some(r=>r.page==='p2'));assert.ok(requests.some(r=>r.q?.includes(nested)));
 assert.match(await page.getByRole('status').textContent(),/1 مستبعد/);
 assert.equal(await page.evaluate(()=>Object.values(localStorage).includes('synthetic-drive-token')),false);
 assert.deepEqual(await page.evaluate(()=>window.oauthRequests.map(x=>[x.scope,x.include_granted_scopes])),Array.from({length:5},()=>[scope,false]));
 await page.locator('input[webkitdirectory]').setInputFiles(local);
 await page.getByRole('button',{name:'إضافة المجلد المحلي'}).click();
 await page.waitForFunction(()=>window.testTables.sd_external_folders.length===2&&window.testTables.sd_external_folders.every(f=>f.last_sync_at));
 assert.equal(await page.evaluate(()=>window.testTables.sd_external_files.length),4);
 assert.equal((await page.evaluate(()=>window.summary())).files,3,'dedup local + Drive by content');
 await page.getByRole('button',{name:/تحليل محتوى المجلدات|عرض التحليل المحفوظ/}).click();
 await page.locator('[data-kind=direct]').first().waitFor();
 assert.equal(await page.locator('[data-kind=direct]').count(),3);
 assert.equal(await page.evaluate(()=>window.testTables.sd_evidence.length),0,'analysis does not approve');
 await page.locator('[data-kind=direct]').filter({hasText:'first.txt'}).locator('input[type=checkbox]').check();
 await page.locator('.sd-external-review input').check();
 await page.getByRole('button',{name:'اعتماد وربط الشواهد المحددة (خاصة)'}).click();
 await page.waitForFunction(()=>window.testTables.sd_evidence.length===1);
 const saved=await page.evaluate(()=>JSON.stringify(window.testTables.sd_evidence[0]));
 const downloads=requests.filter(r=>r.path.includes('drivefile')).length;
 removed=true;
 await page.getByRole('button',{name:'تحديث من Drive',exact:true}).click();
 await page.waitForFunction(()=>window.testTables.sd_external_files.find(f=>f.drive_file_id==='drivefile000001')?.present===false);
 assert.equal(await page.evaluate(()=>JSON.stringify(window.testTables.sd_evidence[0])),saved,'approved snapshot preserved after source deletion');
 assert.equal(requests.filter(r=>r.path.includes('drivefile')).length,downloads,'unchanged Drive files not downloaded again');
 assert.deepEqual(violations,[]);assert.deepEqual(errors,[]);
 console.log('PASS: synthetic OAuth timeout, popup closure, invalid scope, denial, read-only API, nested/paginated Drive import, unsupported exclusion, local/Drive dedup, explicit approval and preservation after sync');
}finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true});}
