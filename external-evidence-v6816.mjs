// V68.16.8 - V71 workflow preserved; browse saved files and review every source.
const BUCKET='sd-external-evidence', FOLDERS='sd_external_folders', FILES='sd_external_files', MAX_BYTES=50*1024*1024, MAX_TEXT=160000, MAX_PAGES=100;
export const IMPORT_BATCH_FILES=20, IMPORT_BATCH_BYTES=100*1024*1024;
export function fitsImportBatch(count,bytes,nextBytes){return count<IMPORT_BATCH_FILES&&Number.isFinite(nextBytes)&&nextBytes>0&&nextBytes<=MAX_BYTES&&bytes+nextBytes<=IMPORT_BATCH_BYTES;}
const ALLOWED=/\.(pdf|docx|xlsx|pptx|png|jpe?g|webp|txt|csv)$/i;
export function driveFolderId(input){
 try{const u=new URL(input.trim());if(u.protocol!=='https:'||u.hostname!=='drive.google.com'||u.username||u.password||u.port)return null;const id=u.pathname.match(/\/folders\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1]||(u.pathname==='/open'?u.searchParams.get('id'):null);return /^[A-Za-z0-9_-]{10,180}$/.test(id||'')?id:null;}catch{return null;}
}
export function uniqueByHash(rows){
 const rank={read:3,partial:2,unreadable:1},best=new Map();
 for(const row of rows){const old=best.get(row.content_sha256);if(!old||(rank[row.index_state]||0)>(rank[old.index_state]||0))best.set(row.content_sha256,row);}return [...best.values()];
}
const hex=buf=>Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('');
const digest=async file=>hex(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()));
const check=r=>{if(r.error)throw Error(r.error.message||'تعذر تنفيذ العملية');return r.data;};
const clean=v=>String(v||'').replace(/\u0000/g,'').trim();
const ext=name=>name.split('.').at(-1).toLowerCase();
function dom(tag,parent,text){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(parent)parent.append(n);return n;}
function button(parent,label,action){const n=dom('button',parent,label);n.type='button';n.onclick=action;return n;}
function field(parent,label,type='text'){const l=dom('label',parent,label);l.style.display='grid';l.style.gap='6px';const n=dom('input',l);n.type=type;return n;}
function panel(parent){const n=dom('section',parent);n.className='bridge-missing-row';return n;}
const meta=(p,t)=>{const n=dom('p',p,t);n.className='bridge-meta';return n;};
const pause=()=>new Promise(r=>setTimeout(r,0));
class ImportPaused extends Error {}
function deadline(p,ms,message){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));}
let pdfModule,zipModule,ocrWorker;
async function ocr(image){
 if(!ocrWorker){
  const m=await import('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/+esm');
  const create=m.createWorker||m.default?.createWorker;
  if(!create)throw Error('تعذر تحميل التعرف على النصوص');
  const creating=create('ara+eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',langPath:'https://tessdata.projectnaptha.com/4.0.0',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1'});
  try{ocrWorker=await deadline(creating,120000,'تعذر تجهيز التعرف على النص خلال المهلة');}catch(e){void creating.then(w=>w.terminate()).catch(()=>{});throw e;}
 }
 try{return clean((await deadline(ocrWorker.recognize(image),120000,'تجاوز التعرف على النص مهلة الصفحة')).data.text);}
 catch(e){const w=ocrWorker;ocrWorker=null;if(w)void w.terminate().catch(()=>{});throw e;}
}
async function releaseOCR(){if(ocrWorker){const w=ocrWorker;ocrWorker=null;try{await w.terminate()}catch{}}}
function xml(s){const d=new DOMParser().parseFromString(s,'application/xml');if(d.querySelector('parsererror'))throw Error('صيغة XML غير صالحة');return d;}
const byTag=(d,t)=>Array.from(d.getElementsByTagNameNS('*',t));
const paraText=(p)=>byTag(p,'t').map(t=>t.textContent).join('');
async function extract(file,report=()=>{}){
 let pages=[],partial=false,remaining=MAX_TEXT;
 function add(label,value){
  const s=clean(value);if(!s){partial=true;return;}if(remaining<=0||pages.length>=MAX_PAGES){partial=true;return;}
  const t=s.slice(0,remaining);if(t.length<s.length)partial=true;pages.push({label,text:t});remaining-=t.length;
 }
 try{
  const t=ext(file.name);report('قراءة محتوى الملف');
  if(t==='pdf'){
   pdfModule??=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs');
   pdfModule.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs';
   const pdf=await pdfModule.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,disableFontFace:true}).promise;
   try{if(pdf.numPages>MAX_PAGES)partial=true;
    for(let i=1;i<=Math.min(pdf.numPages,MAX_PAGES)&&remaining>0;i++){
     report('قراءة صفحة '+i+' / '+Math.min(pdf.numPages,MAX_PAGES));await pause();
     const page=await pdf.getPage(i);try{
      const content=await page.getTextContent();let s=content.items.map(x=>x.str||'').join(' ');
      if(clean(s).length<45){report('التعرّف على النص بالصورة — صفحة '+i+' / '+Math.min(pdf.numPages,MAX_PAGES));try{const base=page.getViewport({scale:1}),view=page.getViewport({scale:Math.min(2,1800/Math.max(base.width,base.height))});const canvas=document.createElement('canvas');canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);await page.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise;const read=await ocr(canvas);if(read.length>s.length)s=read;partial=true;canvas.width=canvas.height=0;}catch{partial=true;}}
      add('صفحة '+i,s);
     }finally{page.cleanup?.();}await pause();
    }
    if(remaining<=0)partial=true;
   }finally{await pdf.destroy();}
  }else if(/^(png|jpe?g|webp)$/.test(t)){const image=await createImageBitmap(file);try{const scale=Math.min(1,2000/Math.max(image.width,image.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(image.width*scale));c.height=Math.max(1,Math.round(image.height*scale));c.getContext('2d').drawImage(image,0,0,c.width,c.height);add('الصورة (نص OCR)',await ocr(c));partial=true;c.width=c.height=0;}finally{image.close();}}
  else if(t==='txt'||t==='csv'){add('النص',await file.text());}
  else{
   zipModule??=(await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm')).default;
   const z=await zipModule.loadAsync(await file.arrayBuffer());
   async function read(path){const entry=z.file(path);if(!entry)return null;if((entry._data?.uncompressedSize||0)>8*1024*1024){partial=true;return null;}const s=await entry.async('string');if(s.length>8000000){partial=true;return null;}return xml(s);}
   if(t==='docx'){
    const d=await read('word/document.xml');if(!d)throw Error('محتوى Word غير مقروء');const p=byTag(d,'p').map(paraText).filter(Boolean);let chunk='';let k=1;
    for(const s of p){if(chunk.length+s.length>3500&&chunk){add('مقطع Word '+k++,chunk);chunk='';}chunk+=s+'\n';}if(chunk)add('مقطع Word '+k,chunk);
    if(Object.keys(z.files).some(x=>/^word\/media\//.test(x)))partial=true;
   }else if(t==='pptx'){
    const files=Object.keys(z.files).filter(x=>/^ppt\/slides\/slide\d+\.xml$/.test(x)).sort((a,b)=>Number(a.match(/(\d+)\.xml/)[1])-Number(b.match(/(\d+)\.xml/)[1]));
    for(const p of files.slice(0,100)){const d=await read(p);if(d)add('شريحة '+p.match(/(\d+)\.xml/)[1],byTag(d,'p').map(paraText).join('\n'));}
    if(files.length>100||Object.keys(z.files).some(x=>/^ppt\/media\//.test(x)))partial=true;
   }else if(t==='xlsx'){
    const shared=await read('xl/sharedStrings.xml');const strings=shared?byTag(shared,'si').map(paraText):[];
    const work=await read('xl/workbook.xml'),rel=await read('xl/_rels/workbook.xml.rels');
    const targets=new Map(rel?byTag(rel,'Relationship').map(x=>[x.getAttribute('Id'),x.getAttribute('Target')]):[]);
    const sheets=work?byTag(work,'sheet'):[];
    for(let i=0;i<Math.min(100,sheets.length);i++){
     const sh=sheets[i],rid=sh.getAttribute('r:id'),target=targets.get(rid)||'',path=target.startsWith('/')?target.slice(1):'xl/'+target;
     if(!/^xl\/worksheets\/sheet\d+\.xml$/.test(path)){partial=true;continue;}
     const d=await read(path);if(!d){partial=true;continue;}const rows=byTag(d,'row');let lines=[],start=1;
     for(let ri=0;ri<rows.length;ri++){if(remaining<=0){partial=true;break;}const values=byTag(rows[ri],'c').map(c=>{const v=byTag(c,'v')[0]?.textContent??'';return c.getAttribute('t')==='s'?(strings[Number(v)]||''):c.getAttribute('t')==='inlineStr'?paraText(c):v;}).filter(Boolean);if(values.length)lines.push('صف '+(rows[ri].getAttribute('r')||ri+1)+': '+values.join(' | '));if(lines.join('\n').length>3500){add('ورقة '+(i+1)+'، مجموعة '+start++,lines.join('\n'));lines=[];}}if(lines.length)add('ورقة '+(i+1)+'، مجموعة '+start,lines.join('\n'));
    }
    if(sheets.length>100||Object.keys(z.files).some(x=>/^xl\/media\//.test(x)))partial=true;
   }else throw Error('نوع غير مدعوم');
  }
 }catch(e){if(e instanceof ImportPaused)throw e;partial=true;}
 return {pages,index_state:pages.length?(partial?'partial':'read'):'unreadable'};
}
let googleScriptPending;
async function loadScript(src){
 if(window.google?.accounts?.oauth2)return;
 if(!googleScriptPending)googleScriptPending=new Promise((resolve,reject)=>{
  const s=document.createElement('script');s.src=src;s.async=true;
  const fail=message=>{clearTimeout(timer);s.onload=s.onerror=null;s.remove();reject(Error(message));};
  const timer=setTimeout(()=>fail('انتهت مهلة تحميل خدمة Google. تحقق من الاتصال ثم حاول مجددًا.'),15000);
  s.onload=()=>{if(!window.google?.accounts?.oauth2){fail('لم تكتمل تهيئة خدمة Google. أعد المحاولة.');return;}clearTimeout(timer);resolve();};
  s.onerror=()=>fail('تعذر تحميل خدمة Google. تحقق من الاتصال ثم حاول مجددًا.');
  document.head.append(s);
 }).finally(()=>{googleScriptPending=null;});
 return googleScriptPending;
}
const GOOGLE_SCOPE='https://www.googleapis.com/auth/drive.readonly';
async function getDriveToken(clientId){
 if(!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId))throw Error('أدخل معرّف OAuth Client ID المعتمد للمنصة (ليس كلمة مرور أو مفتاحًا سريًا).');
 if(!window.google?.accounts?.oauth2)await loadScript('https://accounts.google.com/gsi/client');
 return new Promise((resolve,reject)=>{
  const api=window.google.accounts.oauth2;let done=false;
  const finish=(error,token)=>{if(done)return;done=true;clearTimeout(timer);if(error)reject(Error(error));else resolve(token);};
  const timer=setTimeout(()=>finish('انتهت مهلة تفويض Google (90 ثانية). أغلق نافذة التفويض القديمة وأعد المحاولة.'),90000);
  try{
   const client=api.initTokenClient({client_id:clientId,scope:GOOGLE_SCOPE,include_granted_scopes:false,callback:r=>{
    if(done)return;
    if(r?.error==='access_denied')finish('لم تُمنح صلاحية قراءة Drive');
    else if(r?.error==='invalid_scope'||r?.error==='unauthorized_client')finish('تعذر تفويض قراءة Drive. تحقق من إعدادات OAuth وصلاحية drive.readonly.');
    else if(r?.error||!r?.access_token||!api.hasGrantedAllScopes(r,GOOGLE_SCOPE))finish('لم تُمنح صلاحية قراءة Drive');
    else finish(null,r.access_token);
   },error_callback:e=>finish(e?.type==='popup_closed'?'أُغلقت نافذة تفويض Google. يمكنك إعادة المحاولة.':e?.type==='popup_failed_to_open'?'تعذر فتح نافذة Google. تحقق من السماح بالنوافذ المنبثقة.':'تعذر الاتصال بـ Google. حاول مجددًا.')});
   client.requestAccessToken({prompt:'consent'});
  }catch{finish('تعذر بدء تفويض Google. تحقق من إعدادات OAuth ثم أعد المحاولة.');}
 });
}
async function driveFetch(path,token,params={}){
 const u=new URL('https://www.googleapis.com/drive/v3/'+path);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
 const r=await fetch(u,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(60000)});
 if(!r.ok)throw Error(r.status===401?'انتهت صلاحية Google، أعد الاتصال.':r.status===403?'لا توجد صلاحية قراءة أو تنزيل الملف من Drive.':'تعذر قراءة Drive ('+r.status+').');return r;
}
async function listDrive(root,token,onProgress=()=>{}){
 const rootInfo=await (await driveFetch('files/'+root,token,{fields:'id,name,mimeType,trashed',supportsAllDrives:'true'})).json();
 if(rootInfo.trashed||rootInfo.mimeType!=='application/vnd.google-apps.folder')throw Error('الرابط لا يشير إلى مجلد Drive متاح.');
 const out=[],queue=[{id:root,path:[],depth:0}],seen=new Set();let skipped=0;
 while(queue.length){const f=queue.shift();if(seen.has(f.id))continue;seen.add(f.id);if(f.depth>30||seen.size>1000)throw Error('هيكل المجلد كبير جدًا؛ قسّمه إلى مجلدات أصغر.');
  let next;do{const q={q:"'"+f.id+"' in parents and trashed = false",fields:'nextPageToken,files(id,name,mimeType,size,modifiedTime,md5Checksum)',pageSize:'1000',supportsAllDrives:'true',includeItemsFromAllDrives:'true'};if(next)q.pageToken=next;onProgress(seen.size,out.length);const result=await(await driveFetch('files',token,q)).json();next=result.nextPageToken;
   for(const x of result.files||[]){if(!/^[A-Za-z0-9_-]{10,180}$/.test(x.id)){skipped++;continue;}const name=x.name.replace(/[\/\u0000]/g,'_');if(x.mimeType==='application/vnd.google-apps.folder'){queue.push({id:x.id,path:[...f.path,name],depth:f.depth+1});continue;}
    if(/^application\/vnd\.google-apps\.(document|spreadsheet|presentation)$/.test(x.mimeType)){x.exportPdf=true;x.name=name+'.pdf';}else{x.name=name;if(!ALLOWED.test(name)){skipped++;continue;}}
    if(Number(x.size||0)>MAX_BYTES){skipped++;continue;}out.push({...x,path:[...f.path,x.name].join('/')});if(out.length>2000)throw Error('المجلد يحتوي أكثر من 2000 ملف مدعوم؛ قسّمه إلى مجلدات.');
   }
  }while(next);
 }
 const counts=new Map();for(const x of out)counts.set(x.path,(counts.get(x.path)||0)+1);for(const x of out)if(counts.get(x.path)>1)x.path=x.path+' ['+x.id+']';
 return {out,skipped};
}
async function downloadDrive(x,token){
 const r=await driveFetch('files/'+x.id+(x.exportPdf?'/export':''),token,x.exportPdf?{mimeType:'application/pdf'}:{alt:'media',supportsAllDrives:'true'});
 const b=await r.blob();if(b.size>MAX_BYTES)throw Error('يتجاوز الملف 50 MB');return new File([b],x.name,{type:x.exportPdf?'application/pdf':(x.mimeType||b.type)});
}
async function rows(db,table,filter,cols='*',order='id'){
 const out=[];for(let from=0;;from+=500){const q=filter(db.from(table).select(cols)).order(order,{ascending:true}).range(from,from+499),batch=check(await q)||[];out.push(...batch);if(batch.length<500)break;}return out;
}
const fileCols='id,folder_id,relative_path,file_name,drive_file_id,content_sha256,object_path,mime_type,file_size,index_state,present,indexed_at';
export const MATCH_ENGINE='V68.16-content-features-3';
export const MATCH_FUNCTION='sd-external-match-v6816-v3';
export function validExternalResults(files,assessments){
 const byId=new Map(files.map(f=>[f.id,f])),out=new Map();
 for(const a of assessments){const f=byId.get(a.file_id);if(f&&f.present&&f.index_state!=='unreadable'&&f.content_sha256===a.content_sha256&&f.indexed_at&&f.indexed_at===a.result?.indexed_at&&a.result?.engine_version===MATCH_ENGINE&&a.result.file_id===f.id)out.set(f.id,a.result);}
 return out;
}
async function savedExternalResults(db,schoolId,element,files){
 if(!element?.id||!String(element.details||'').trim()||!files.length)return new Map();
 const criterion=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(element.title+'\n'+element.details)));
 const assessments=await rows(db,'sd_external_assessments',q=>q.eq('school_id',schoolId).eq('element_id',element.id).eq('criterion_hash',criterion).eq('engine_version',MATCH_ENGINE),'file_id,content_sha256,result','file_id');
 return validExternalResults(files,assessments);
}
export function validateAnalysisBatch(batch,data){
 if(!data?.success)throw Error(data?.error||'تعذر التحليل الذكي');
 if(data.version!==MATCH_ENGINE)throw Error('إصدار محرك الترشيح لا يطابق الواجهة؛ لم تُعتمد نتائج الدفعة.');
 const expected=new Map(batch.map(f=>[f.id,f]));
 const response=data.results;
 if(!Array.isArray(response)||response.length!==batch.length||new Set(response.map(r=>r?.file_id)).size!==batch.length||response.some(r=>!expected.has(r?.file_id)||r.engine_version!==MATCH_ENGINE||!expected.get(r.file_id).indexed_at||r.indexed_at!==expected.get(r.file_id).indexed_at))throw Error('نتيجة الدفعة غير مكتملة أو تغير فهرس الملف؛ أعد التحليل.');
 return response;
}
export async function analyzeExternalSource({db,schoolId,element,analyze=false,onProgress=()=>{}}){
 const active=await rows(db,FOLDERS,q=>q.eq('school_id',schoolId).eq('archived',false),'id');
 const ids=new Set(active.map(f=>f.id));
 const all=uniqueByHash((await rows(db,FILES,q=>q.eq('school_id',schoolId).eq('present',true),fileCols)).filter(f=>ids.has(f.folder_id)));
 const existing=check(await db.from('sd_evidence').select('external_content_sha256').eq('school_id',schoolId).eq('element_id',element.id))||[];
 const attached=new Set(existing.map(x=>x.external_content_sha256).filter(Boolean));
 const ready=all.filter(f=>f.index_state!=='unreadable'&&!attached.has(f.content_sha256));
 const results=await savedExternalResults(db,schoolId,element,ready);let analysisError=null;
 if(analyze&&String(element.details||'').trim()){
  const pending=ready.filter(f=>!results.has(f.id)).slice(0,IMPORT_BATCH_FILES);
  for(let i=0;i<pending.length;i+=15){
   const batch=pending.slice(i,i+15);onProgress(results.size,ready.length);
   try{
    const data=check(await db.functions.invoke(MATCH_FUNCTION,{body:{school_id:schoolId,element_id:element.id,file_ids:batch.map(f=>f.id)}}));
    for(const r of validateAnalysisBatch(batch,data))results.set(r.file_id,r);
    onProgress(results.size,ready.length);
   }catch(e){analysisError=e?.message||'تعذر التحليل الذكي';break;}
  }
 }
 return {files:all.length,eligible:ready.length,analyzed:results.size,recommended:[...results.values()].filter(x=>x.recommended===true).length,supporting:[...results.values()].filter(x=>!x.recommended&&x.supporting===true).length,remaining:Math.max(0,ready.length-results.size),results,error:analysisError};
}
export async function openExternalEvidence({db,schoolId,userId,element,goBack,afterLink,afterClose,clientIdDefault=''}){
 const d=dom('dialog',document.body);d.className='bridge-picker sd-external-evidence';d.setAttribute('aria-label','المجلدات الخارجية للشواهد');
 const style=dom('style',d);style.textContent=`
 .sd-external-evidence {direction:rtl;font-size:16px;line-height:1.65;color:#173f39}
 .sd-external-evidence .bridge-dialogbody {font-size:16px;line-height:1.65}
 .sd-external-evidence .bridge-meta {font-size:14px!important;line-height:1.65!important;color:#36554f!important;opacity:1!important;overflow-wrap:anywhere}
 .sd-external-evidence h3 {font-size:18px;line-height:1.5;margin:0 0 10px}
 .sd-external-evidence .bridge-sourcecard {padding:14px;margin:10px 0;border:1px solid #c4d9d2;border-radius:12px;background:#fff;overflow-wrap:anywhere}
 .sd-external-evidence .bridge-source-title {display:flex!important;align-items:flex-start;gap:10px;font-size:17px!important;line-height:1.6;color:#153e35}
 .sd-external-evidence input[type=checkbox] {width:20px!important;height:20px!important;flex:0 0 20px;margin:4px 0;accent-color:#176b59}
 .sd-external-evidence .sd-external-pick p {font-size:15px;line-height:1.65;margin:8px 0}
 .sd-external-evidence .sd-external-pick button {font-size:15px;white-space:normal;line-height:1.5;max-width:100%}
 .sd-external-evidence .sd-external-summary {font-size:15px;font-weight:650;background:#edf7f2;border:1px solid #c4d9d2;border-radius:9px;padding:10px 12px;margin:12px 0;line-height:1.7}
 .sd-external-evidence .sd-external-score {font-weight:700;color:#155c48}
 .sd-external-evidence .sd-external-support {color:#855315}
 .sd-external-evidence .sd-external-pick details summary {cursor:pointer;font-size:15px;color:#173f39;font-weight:650;padding:8px 0;line-height:1.6}
 .sd-external-evidence .sd-external-pick [data-kind=excluded] {background:#f7f9f8}
 .sd-external-evidence .sd-external-review {display:flex;align-items:flex-start;gap:8px;font-size:15px;line-height:1.65;margin:12px 0}
 .sd-external-evidence .sd-external-pick input[type=search] {box-sizing:border-box;width:100%;font-size:16px;min-width:0}
 @media(max-width:520px){.sd-external-evidence .bridge-sourcecard{padding:10px}.sd-external-evidence .bridge-source-title{font-size:16px!important}}
 `;
 const head=dom('div',d);head.className='bridge-dialoghead';const ht=dom('div',head);dom('h2',ht,'المجلدات الخارجية للشواهد');if(element)meta(ht,element.title);const close=button(head,goBack||'إغلاق',()=>d.close());
 const progressBox=dom('section',d);progressBox.style.cssText='flex:0 0 auto;padding:8px 14px;background:#eaf5ee;border-bottom:1px solid #c8ded2;color:#143f35;display:grid;gap:5px';
 const status=dom('div',progressBox,'جارٍ تحميل المجلدات المرتبطة…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.style.cssText='white-space:normal;overflow-wrap:anywhere;font-size:14px;font-weight:600;line-height:1.45';
 const bar=dom('progress',progressBox);bar.style.cssText='width:100%;height:12px;accent-color:#176b59';bar.hidden=true;bar.setAttribute('aria-label','تقدم استيراد الملفات');
 const stop=button(progressBox,'إيقاف آمن بعد العملية الحالية',()=>{stopRequested=true;stop.disabled=true;stop.textContent='جارٍ الإيقاف الآمن…';});stop.hidden=true;stop.style.cssText='justify-self:start;font-size:13px;padding:5px 12px';
 const body=dom('div',d);body.className='bridge-dialogbody';const manage=panel(body);dom('h3',manage,'إضافة مجلد جديد');
 const name=field(manage,'اسم المجلد');name.maxLength=180;
 const local=field(manage,'مجلد من الجهاز','file');local.multiple=true;local.setAttribute('webkitdirectory','');local.setAttribute('directory','');const localCount=meta(manage,'لم يتم اختيار مجلد بعد.');local.onchange=()=>{if(!name.value.trim()&&local.files.length)name.value=local.files[0].webkitRelativePath.split('/')[0];localCount.textContent=local.files.length?'تم اختيار '+local.files.length+' ملف. اضغط إضافة لبدء الاستيراد.':'لم يتم اختيار مجلد بعد.';};
 meta(manage,'اختر مجلدًا مصرحًا به فقط. تُحفظ الملفات بصورة خاصة ضمن المدرسة. الدفعة الواحدة: حتى 20 ملفًا جديدًا أو متغيرًا و100 MB إجمالًا، وبحد 50 MB للملف. استكمل الدفعة التالية بعد انتهاء الحالية.');
 button(manage,'إضافة المجلد المحلي',()=>work(async()=>{const chosen=[...local.files];if(!chosen.length)throw Error('اختر مجلدًا من الجهاز.');if(!name.value.trim())throw Error('أدخل اسم المجلد.');
  const title=name.value.trim();const same=folders.filter(f=>f.kind==='local'&&f.name===title&&!f.last_sync_at);let folder,resume=false;
  if(same.length>1)throw Error('يوجد أكثر من مجلد بنفس الاسم لم يكتمل. اختر المجلد المطلوب من القائمة لاستكماله، أو استخدم اسمًا آخر.');
  if(same.length===1){if(!confirm('يوجد مجلد غير مكتمل بهذا الاسم. هل تريد استكماله من المجلد نفسه دون تكرار الملفات المحفوظة؟'))return;folder=same[0];resume=true;}
  else{status.textContent='جارٍ إنشاء سجل المجلد…';folder=check(await db.from(FOLDERS).insert({name:title,kind:'local',school_id:schoolId,created_by:userId}).select().single());}
  await importFiles(folder,chosen.map(f=>({path:f.webkitRelativePath.split('/').slice(1).join('/')||f.name,file:f})),null,0,resume);local.value='';name.value='';localCount.textContent='لم يتم اختيار مجلد بعد.';await draw();
 }));
 const driveBox=dom('details',manage);dom('summary',driveBox,'إضافة مجلد Google Drive');driveBox.addEventListener('toggle',()=>{if(driveBox.open&&!window.google?.accounts?.oauth2)void loadScript('https://accounts.google.com/gsi/client').catch(()=>{});},{once:true});const driveUrl=field(driveBox,'رابط المجلد','url');driveUrl.placeholder='https://drive.google.com/drive/folders/…';const clientId=field(driveBox,'معرّف OAuth المعتمد للمنصة (Client ID)');clientId.placeholder='…apps.googleusercontent.com';clientId.value=clientIdDefault||localStorage.getItem('sd-drive-client-id:'+schoolId)||'';
 meta(driveBox,'يتطلب إعداد Google Drive API وOAuth لتطبيق الويب. يُستخدم تصريح قراءة مؤقت من حساب Google، ولا تحفظ المنصة الرمز. لا تجعل المجلد عامًا. تتم المزامنة بإذن المستخدم عند الطلب.');
 button(driveBox,'إضافة وربط المجلد',()=>work(async()=>{const id=driveFolderId(driveUrl.value);if(!id)throw Error('أدخل رابط مجلد Google Drive صالحًا.');if(!name.value.trim())throw Error('أدخل اسم المجلد.');const token=await tokenForDrive();const listing=await listDriveForImport(id,token);const prior=folders.find(f=>f.kind==='drive'&&f.drive_id===id&&!f.last_sync_at);const folder=prior||check(await db.from(FOLDERS).insert({name:name.value.trim(),kind:'drive',drive_id:id,school_id:schoolId,created_by:userId}).select().single());await importFiles(folder,listing.out.map(x=>({path:x.path,drive:x})),token,listing.skipped,!!prior);driveUrl.value='';name.value='';await draw();}));
 meta(body,'يقوم الفهرس بقراءة النص من المحتوى. الملفات والصور نفسها لا ترسل إلى نموذج الذكاء؛ تُرسل فقط خصائص تعليمية منضبطة وعبارات واردة في المؤشر العام. الدرجات تقديرية داخلية ولا تثبت تحقق المؤشر.');
 const collections=panel(body);const pick=element?panel(body):null;if(pick){pick.classList.add('sd-external-pick');body.insertBefore(pick,manage);}let busy=false,stopRequested=false,folders=[],files=[],results=new Map(),selected=new Set(),selectedSource=new Map(),pickerFolder='',pickerQuery='',pickerOthers=true;const continuations=new Map();
 d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});d.addEventListener('close',()=>{d.remove();void releaseOCR();if(afterClose)void Promise.resolve().then(afterClose).catch(()=>{});},{once:true});d.showModal();
 async function work(fn){if(busy||!d.open)return;busy=true;stopRequested=false;const controls=[...d.querySelectorAll('button,input,select')];const prior=controls.map(n=>n.disabled);controls.forEach(n=>n.disabled=true);status.textContent='جارٍ تنفيذ الطلب…';await pause();try{await fn();if(status.textContent==='جارٍ تنفيذ الطلب…')status.textContent='جاهز — اختر مجلدًا أو تابع العمل.';}catch(e){status.textContent=e?.message||String(e);}finally{bar.hidden=true;stop.hidden=true;stopRequested=false;busy=false;controls.forEach((n,i)=>{if(n.isConnected)n.disabled=prior[i];});close.disabled=false;await releaseOCR();}}
 async function tokenForDrive(){const value=clientId.value.trim();status.textContent='بانتظار موافقتك في نافذة Google — أكمل التفويض أو أغلق النافذة.';const t=await getDriveToken(value);localStorage.setItem('sd-drive-client-id:'+schoolId,value);return t;}
 async function listDriveForImport(id,token){status.textContent='تم التفويض. جارٍ التحقق من مجلد Drive…';return listDrive(id,token,(folders,files)=>{status.textContent='جارٍ قراءة بنية Drive — '+folders+' مجلد، '+files+' ملف مدعوم حتى الآن…';});}
 async function importFiles(folder,items,token=null,skipped=0,resume=false,carry=null){
  const state=carry||{items,offset:0,resume,skipped,errors:0,seen:new Set()};
  // Keep a stable in-memory queue for the current dialog. After reload, reselect the same
  // full folder; hashes/Drive metadata recover saved progress without deleting history.
  items=state.items;bar.hidden=false;bar.max=Math.max(items.length,1);bar.value=state.offset;stop.hidden=false;stop.disabled=false;stop.textContent='إيقاف آمن بعد العملية الحالية';
  status.textContent='جارٍ التحقق من الملفات المحفوظة في '+folder.name+'…';
  const existing=await rows(db,FILES,q=>q.eq('school_id',schoolId).eq('folder_id',folder.id),fileCols);
  const map=new Map(existing.map(f=>[f.relative_path,f]));let imported=0,same=0,errors=0,unread=0,stopped=false,capped=false,processed=state.offset,batchCount=0,batchBytes=0,driveAttempts=0,driveReservedBytes=0,lastError='';
  // A partial update must be visible as incomplete even after closing or reloading.
  check(await db.from(FOLDERS).update({last_sync_at:null}).eq('school_id',schoolId).eq('id',folder.id));
  for(let i=state.offset;i<items.length;i++){
   if(stopRequested){stopped=true;break;}
   if(batchCount>=IMPORT_BATCH_FILES){capped=true;break;}
   const x=items[i];let done=false;
   const report=stage=>{if(stopRequested)throw new ImportPaused();status.textContent='الدفعة: '+batchCount+'/'+IMPORT_BATCH_FILES+' · '+(batchBytes/1048576).toFixed(1)+' / 100 MB | الملف '+(i+1)+' / '+items.length+' — '+stage+' | '+imported+' محفوظ جديد، '+same+' محفوظ سابقًا، '+errors+' خطأ';};
   try{
    report('التحقق من الملف');
    if(!x.path||x.path.length>800||state.seen.has(x.path)){state.skipped++;done=true;continue;}
    const old=map.get(x.path);
    if(!ALLOWED.test(x.file?.name||x.drive?.name||'')||(x.file&&(!x.file.size||x.file.size>MAX_BYTES))){state.skipped++;state.seen.add(x.path);done=true;continue;}
    // Drive metadata avoids unnecessary downloads for already indexed, unchanged files.
    const modified=Date.parse(x.drive?.modifiedTime||''),indexed=Date.parse(old?.indexed_at||'');
    if(x.drive&&old?.drive_file_id===x.drive.id&&Number.isFinite(modified)&&Number.isFinite(indexed)&&modified<=indexed&&(x.drive.exportPdf||Number(x.drive.size)===Number(old.file_size))&&(old.index_state==='read'||(state.resume&&old.index_state==='partial'))){
     if(!old.present)check(await db.from(FILES).update({present:true}).eq('school_id',schoolId).eq('id',old.id));same++;state.seen.add(x.path);done=true;continue;
    }
    const estimate=x.file?x.file.size:(x.drive.exportPdf||!Number(x.drive.size)?MAX_BYTES:Number(x.drive.size));
    if(!fitsImportBatch(batchCount,batchBytes,estimate)){capped=true;break;}
    if(x.drive){if(!fitsImportBatch(driveAttempts,driveReservedBytes,estimate)){capped=true;break;}driveAttempts++;driveReservedBytes+=estimate;}
    report('قراءة الملف والتحقق من حجمه');const f=x.file||await downloadDrive(x.drive,token);if(!f.size||f.size>MAX_BYTES||f.name.length>255)throw Error('ملف غير صالح');
    if(x.drive&&f.size>estimate){driveReservedBytes+=f.size-estimate;if(driveReservedBytes>IMPORT_BATCH_BYTES){capped=true;break;}}
    if(!fitsImportBatch(batchCount,batchBytes,f.size)){capped=true;break;}
    report('التحقق من البصمة ومنع التكرار');const hash=await digest(f);
    if(old?.content_sha256===hash&&(old.index_state==='read'||(state.resume&&old.index_state==='partial'))){if(!old.present)check(await db.from(FILES).update({present:true}).eq('school_id',schoolId).eq('id',old.id));same++;state.seen.add(x.path);done=true;continue;}
    // Count bytes before expensive indexing, including failed processing attempts.
    batchCount++;batchBytes+=f.size;
    const parsed=await extract(f,report);if(parsed.index_state==='unreadable')unread++;report('رفع الملف وحفظ الفهرس');
    const object=old?.content_sha256===hash?old.object_path:schoolId+'/'+folder.id+'/'+crypto.randomUUID()+'.'+ext(f.name);
    if(old?.content_sha256!==hash)check(await db.storage.from(BUCKET).upload(object,f,{contentType:f.type||'application/octet-stream',upsert:false}));
    check(await db.from(FILES).upsert({school_id:schoolId,folder_id:folder.id,relative_path:x.path,file_name:f.name,drive_file_id:x.drive?.id||null,content_sha256:hash,object_path:object,mime_type:f.type||'application/octet-stream',file_size:f.size,...parsed,present:true,indexed_at:new Date().toISOString()},{onConflict:'school_id,folder_id,relative_path'}));imported++;state.seen.add(x.path);done=true;
   }catch(e){if(e instanceof ImportPaused){stopped=true;break;}errors++;lastError=e?.message||'خطأ';status.textContent='تعذر ملف ('+(i+1)+'): '+lastError;done=true;}
   finally{if(done){processed=i+1;bar.value=processed;}}
   await pause();
  }
  state.offset=processed;state.errors+=errors;
  const remaining=items.length-processed;
  if(remaining>0){continuations.set(folder.id,state);}
  else{
   continuations.delete(folder.id);
   // Only a fully traversed, successful, non-resumed listing can mark missing files.
   if(!state.errors&&!stopped&&!stopRequested&&!state.resume){for(const old of existing.filter(v=>v.present&&!state.seen.has(v.relative_path)))check(await db.from(FILES).update({present:false}).eq('school_id',schoolId).eq('id',old.id));}
   if(!state.errors&&!stopped&&!stopRequested)check(await db.from(FOLDERS).update({last_sync_at:new Date().toISOString()}).eq('school_id',schoolId).eq('id',folder.id));
  }
  results.clear();selected.clear();selectedSource.clear();status.textContent=(stopped||stopRequested?'توقف الاستيراد بأمان عند '+processed+' / '+items.length+'. ':capped?'اكتملت الدفعة المحددة: '+processed+' / '+items.length+'. ':'انتهى الاستيراد: ')+imported+' مفهرس/مرفوع، '+same+' دون تغيير، '+unread+' غير مقروء، '+state.skipped+' مستبعد، '+state.errors+' خطأ. '+(remaining?'المتبقي '+remaining+' ملف. اضغط «استكمال الدفعة التالية». ':state.errors?'أعد اختيار المجلد الأصلي لاستكمال الملفات المتعثرة. ':'')+(lastError?'آخر خطأ: '+lastError:'')+' الملفات غير المقروءة لا تُرشح تلقائيًا.';
 }
 async function previewFile(f){
  if(!files.some(x=>x.id===f.id&&x.object_path===f.object_path)||!folders.some(x=>x.id===f.folder_id)||!String(f.object_path||'').startsWith(schoolId+'/'+f.folder_id+'/'))throw Error('الملف غير متاح لهذه المدرسة.');
  const signed=check(await db.storage.from(BUCKET).createSignedUrl(f.object_path,300));const preview=dom('dialog',document.body);
  dom('h3',preview,f.file_name);button(preview,'إغلاق',()=>preview.close());
  const a=dom('a',preview,'فتح الملف الأصلي الخاص (الرابط صالح لخمس دقائق)');a.href=signed.signedUrl;a.target='_blank';a.rel='noopener noreferrer';
  preview.addEventListener('close',()=>preview.remove(),{once:true});preview.showModal();
 }
 function indexLabel(f){return {read:'مقروء بالكامل',partial:'قراءة جزئية أو OCR يحتاج تحققًا',unreadable:'غير مقروء'}[f.index_state]||'غير معروف';}
 function browseFolder(item,folder,folderFiles){
  const details=dom('details',item);dom('summary',details,'استعراض ملفات المجلد ('+folderFiles.length+')');
  let initialized=false;
  details.addEventListener('toggle',()=>{if(!details.open||initialized)return;initialized=true;
   if(!folderFiles.length){meta(details,'لا توجد ملفات محفوظة بعد. استكمل استيراد هذا المجلد.');return;}
   const filter=field(details,'البحث في ملفات المجلد','search');filter.placeholder='اسم الملف أو المسار';
   const count=meta(details,''),list=dom('div',details);let limit=50;
   const more=button(details,'عرض المزيد',()=>{limit+=50;render();});
   function render(){
    list.replaceChildren();const q=filter.value.trim().toLowerCase();
    const matches=folderFiles.filter(f=>(f.file_name+' '+f.relative_path).toLowerCase().includes(q));
    for(const f of matches.slice(0,limit)){
     const row=dom('article',list);row.className='bridge-sourcecard';dom('strong',row,f.file_name);meta(row,f.relative_path+' · '+indexLabel(f));
     button(row,'معاينة الملف',()=>work(()=>previewFile(f)));
     if(element)button(row,'اختيار في قائمة الشواهد',()=>work(async()=>{pickerFolder=folder.id;pickerQuery=f.file_name;pickerOthers=true;await drawPicker();pick.scrollIntoView({block:'start',behavior:'auto'});}));
    }
    count.textContent='عرض '+Math.min(limit,matches.length)+' من '+matches.length+' ملف';more.hidden=matches.length<=limit;
    if(!matches.length)meta(list,'لا توجد ملفات مطابقة للبحث.');
   }
   filter.oninput=()=>{limit=50;render();};render();
  });
 }
 async function draw(){
  folders=await rows(db,FOLDERS,q=>q.eq('school_id',schoolId).eq('archived',false),'id,name,kind,drive_id,last_sync_at');
  files=(await rows(db,FILES,q=>q.eq('school_id',schoolId).eq('present',true),fileCols)).filter(f=>folders.some(c=>c.id===f.folder_id));
  collections.replaceChildren();dom('h3',collections,'المجلدات المرتبطة ('+folders.length+')');
  if(!folders.length)meta(collections,'لا توجد مجلدات خارجية بعد.');
  for(const f of folders){const item=dom('article',collections);item.className='bridge-linked-row';dom('strong',item,f.name+' · '+(f.kind==='drive'?'Google Drive':'محلي'));const a=files.filter(x=>x.folder_id===f.id);if(!f.last_sync_at)meta(item,'الاستيراد لم يكتمل بعد؛ يمكنك استكماله من المجلد نفسه.');meta(item,a.length+' ملف · '+a.filter(x=>x.index_state==='read').length+' مقروء بالكامل · '+a.filter(x=>x.index_state==='partial').length+' قراءة جزئية · '+a.filter(x=>x.index_state==='unreadable').length+' غير مقروء');
   browseFolder(item,f,a);
   if(element&&a.length)button(item,'اختيار شواهد من هذا المجلد',()=>work(async()=>{pickerFolder=f.id;pickerQuery='';pickerOthers=true;await drawPicker();pick.scrollIntoView({block:'start',behavior:'auto'});}));
   const pending=continuations.get(f.id);
   if(pending){meta(item,'المتبقي في المجلد: '+(pending.items.length-pending.offset)+' ملف.');button(item,'استكمال الدفعة التالية',()=>work(async()=>{const token=f.kind==='drive'?await tokenForDrive():null;await importFiles(f,pending.items,token,0,pending.resume,pending);await draw();}));}
   else if(f.kind==='drive')button(item,f.last_sync_at?'تحديث من Drive':'استكمال استيراد Drive',()=>work(async()=>{const token=await tokenForDrive(),listing=await listDriveForImport(f.drive_id,token);await importFiles(f,listing.out.map(x=>({path:x.path,drive:x})),token,listing.skipped,!f.last_sync_at);await draw();}));
   else{const inp=field(item,'إعادة اختيار المجلد نفسه لتحديثه','file');inp.setAttribute('webkitdirectory','');inp.multiple=true;button(item,f.last_sync_at?'تحديث الملفات':'استكمال استيراد المجلد',()=>work(async()=>{const a=[...inp.files];if(!a.length)throw Error('اختر المجلد أولًا.');if(!confirm('هل اخترت المجلد الأصلي نفسه بالكامل؟ لا تحذف الشواهد المرتبطة سابقًا.'))return;await importFiles(f,a.map(x=>({path:x.webkitRelativePath.split('/').slice(1).join('/')||x.name,file:x})),null,0,!f.last_sync_at);await draw();}));}
   button(item,'أرشفة المجلد',()=>work(async()=>{if(!confirm('إيقاف ترشيح محتويات المجلد؟ لا تحذف الملفات أو الشواهد المرتبطة سابقًا.'))return;check(await db.from(FOLDERS).update({archived:true}).eq('school_id',schoolId).eq('id',f.id));continuations.delete(f.id);results.clear();selected.clear();selectedSource.clear();await draw();})).className='secondary';
  }
  if(pick){try{results=await savedExternalResults(db,schoolId,element,uniqueByHash(files));}catch{results.clear();}await drawPicker();}
 }
 async function drawPicker(){
  pick.replaceChildren();dom('h3',pick,'الترشيح الذكي للشواهد');meta(pick,'المؤشر: '+element.title);
  const rows=uniqueByHash(files),existing=check(await db.from('sd_evidence').select('external_content_sha256,title,file_name,file_path,file_size').eq('school_id',schoolId).eq('element_id',element.id))||[];
  const attached=new Set(existing.map(x=>x.external_content_sha256).filter(Boolean));for(const h of attached){selected.delete(h);selectedSource.delete(h);}
  const analyze=button(pick,'تحليل محتوى المجلدات',()=>work(async()=>{
   const r=await analyzeExternalSource({db,schoolId,element,analyze:true,onProgress:(done,total)=>{status.textContent='التحليل الذكي: '+done+' / '+total;}});results=r.results;selected.clear();
   selectedSource.clear();status.textContent='تم تحليل '+r.analyzed+' ملف — '+r.recommended+' مرشح، '+r.supporting+' مساند يحتاج استكمالًا. '+(r.error?'تعذرت دفعة: '+r.error+'؛ احتُفظ بالنتائج السابقة واستكمل المتبقي.':r.remaining?'متبقي '+r.remaining+' ملف — استكمل التحليل على دفعة أخرى.':r.recommended+r.supporting?'راجع المرشحات قبل الربط.':'لم يُعثر على شاهد مناسب.');await drawPicker();
  }));analyze.disabled=!rows.some(x=>x.index_state!=='unreadable'&&!attached.has(x.content_sha256));
  const summary=dom('p',pick);summary.className='sd-external-summary';
  if(pickerFolder&&!folders.some(f=>f.id===pickerFolder))pickerFolder='';
  const folderLabel=dom('label',pick,'المجلد');folderLabel.style.display='grid';const folderSelect=dom('select',folderLabel);folderSelect.setAttribute('aria-label','المجلد');
  const allOption=dom('option',folderSelect,'جميع المجلدات');allOption.value='';
  for(const f of folders){const option=dom('option',folderSelect,f.name);option.value=f.id;}folderSelect.value=pickerFolder;
  const search=field(pick,'البحث داخل النتائج','search');search.placeholder='اسم الملف أو المجلد';search.value=pickerQuery;
  meta(pick,'تظهر المرشحات والمساندة والملفات الأخرى للمراجعة اليدوية، حتى قبل التحليل. لا يُعد الملف غير المرشح شاهدًا مثبتًا تلقائيًا.');
  const resultFor=f=>results.get(f.id);
  const list=dom('div',pick),excluded=dom('details',pick),excludedTitle=dom('summary',excluded),excludedList=dom('div',excluded);excluded.open=pickerOthers;let othersLimit=50;const more=button(excluded,'عرض المزيد من الملفات الأخرى',()=>{othersLimit+=50;render();});
  const count=meta(pick,'');const reviewLabel=dom('label',pick);reviewLabel.className='sd-external-review';const review=dom('input',reviewLabel);review.type='checkbox';reviewLabel.append(document.createTextNode('راجعت محتوى الشواهد المحددة وتأكدت من ارتباطها بالمؤشر والمدرسة والفترة.'));
  const link=button(pick,'اعتماد وربط الشواهد المحددة (خاصة)',()=>work(async()=>{
   if(!selected.size||!review.checked)throw Error('حدد الشواهد وأكد مراجعتها.');
   let ok=0,failed=0;
   for(const h of [...selected]){
    const f=files.find(x=>x.id===selectedSource.get(h)&&x.content_sha256===h)||rows.find(x=>x.content_sha256===h);if(!f||attached.has(h))continue;
    let uploaded=null;try{const blob=check(await db.storage.from(BUCKET).download(f.object_path));const actual=await digest(blob);if(actual!==f.content_sha256)throw Error('تغير الملف؛ أعد فهرسته');let duplicate=false;for(const old of existing.filter(x=>x.file_path&&Number(x.file_size)===Number(f.file_size))){try{const prior=check(await db.storage.from('sd-documents').download(old.file_path));if(await digest(prior)===actual){duplicate=true;break;}}catch{}}if(duplicate){selected.delete(f.content_sha256);selectedSource.delete(f.content_sha256);failed++;continue;}uploaded=schoolId+'/'+crypto.randomUUID()+'.'+ext(f.file_name);check(await db.storage.from('sd-documents').upload(uploaded,blob,{contentType:f.mime_type,upsert:false}));
     const r=resultFor(f),folder=folders.find(x=>x.id===f.folder_id);const description=['المصدر: مجلد خارجي — '+folder.name,'مسار الملف: '+f.relative_path,r?.score!=null?'درجة ملاءمة داخلية تقديرية: '+r.score+'/100':null,r?.reason?(r.recommended?'سبب الترشيح: ':r.supporting?'شاهد مساند يحتاج استكمالًا: ':'غير مرشح آليًا؛ اختيار يدوي: ')+r.reason:null,'تمت مراجعة الشاهد يدويًا قبل الربط.'].filter(Boolean).join('\n');
     check(await db.from('sd_evidence').insert({school_id:schoolId,element_id:element.id,created_by:userId,title:f.file_name,description,is_published:false,url:null,file_path:uploaded,file_name:f.file_name,file_type:f.mime_type,file_size:f.file_size,external_content_sha256:f.content_sha256}));uploaded=null;selected.delete(f.content_sha256);selectedSource.delete(f.content_sha256);ok++;
    }catch(e){failed++;if(uploaded)await db.storage.from('sd-documents').remove([uploaded]);}
   }
   status.textContent='تم ربط '+ok+' شاهد؛ '+failed+' لم يُربط (تكرار أو تعذر الحفظ). يمكن متابعة اختيار شواهد أخرى.';if(ok&&afterLink){try{await afterLink(ok);}catch{status.textContent+=' تعذر تحديث ملخص العنصر.';}}await drawPicker();
  }));
  const updateCount=()=>{count.textContent='المحدد للربط: '+selected.size+' شاهد';};
  function card(parent,f,kind){
    const r=resultFor(f),folder=folders.find(x=>x.id===f.folder_id);
    const row=dom('article',parent);row.className='bridge-sourcecard';row.dataset.kind=kind;
    const lbl=dom('label',row);lbl.className='bridge-source-title';const c=dom('input',lbl);c.type='checkbox';c.checked=selected.has(f.content_sha256)||attached.has(f.content_sha256);c.disabled=attached.has(f.content_sha256);dom('strong',lbl,f.file_name);
    c.onchange=()=>{if(c.checked){if(kind==='excluded'&&!confirm('هذا الملف غير مرشح آليًا. هل راجعت محتواه يدويًا؟')){c.checked=false;return;}if(kind==='supporting'&&!confirm('هذا شاهد مساند يحتاج استكمالًا، ولا يثبت تحقق المؤشر وحده. هل راجعت محتواه؟')){c.checked=false;return;}selected.add(f.content_sha256);selectedSource.set(f.content_sha256,f.id);}else{selected.delete(f.content_sha256);selectedSource.delete(f.content_sha256);}review.checked=false;updateCount();};
    meta(row,folder.name+' / '+f.relative_path+' · '+({read:'مقروء',partial:'قراءة جزئية أو OCR يحتاج تحققًا',unreadable:'غير مقروء'}[f.index_state]));
    if(attached.has(f.content_sha256))meta(row,'مرتبط مسبقًا');
    if(existing.some(x=>x.file_name===f.file_name||x.title===f.file_name)&&!attached.has(f.content_sha256))meta(row,'يوجد عنوان مماثل في الشواهد السابقة؛ تحقق من عدم التكرار.');
    if(r?.score!=null){
     const label=kind==='direct'?'مرشح للمراجعة':kind==='supporting'?'شاهد مساند يحتاج استكمالًا — ليس إثبات تحقق':kind==='linked'?'مرتبط مسبقًا':'غير مرشح';
     const rating=dom('p',row,label+' · '+r.score+'/100');rating.className='sd-external-score'+(kind==='supporting'?' sd-external-support':'');
     if(r.reason)dom('p',row,'سبب '+(kind==='excluded'?'الاستبعاد':'الملاءمة')+': '+r.reason);
     if(r.locations?.length)dom('p',row,'مواضع الصلة: '+r.locations.join('، '));
     const detail=dom('details',row);dom('summary',detail,'تفاصيل التقويم وما يحتاج استكمالًا');
     if(r.dimensions)meta(detail,'المؤشر '+r.dimensions.indicator+'/30 · التفاصيل '+r.dimensions.details+'/30 · الأمثلة '+r.dimensions.examples+'/20 · الممارسة '+r.dimensions.practice+'/10 · الصلاحية '+r.dimensions.validity+'/10');
     if(r.missing?.length)for(const item of r.missing)meta(detail,'• '+item);
    }else if(kind!=='linked')dom('p',row,r?.reason||(f.index_state==='unreadable'?'تعذر قراءة الملف؛ لا يمكن ترشيحه آليًا.':'لم يُحلل بعد — لا تُمنح درجة.'));
    button(row,'معاينة الملف',()=>work(()=>previewFile(f)));
  }
  function render(){
   list.replaceChildren();excludedList.replaceChildren();const q=search.value.trim().toLowerCase();
   const groups={direct:[],supporting:[],linked:[],excluded:[]};
   const candidates=pickerFolder?uniqueByHash(files.filter(f=>f.folder_id===pickerFolder)):rows;
   const ranked=[...candidates].sort((a,b)=>(resultFor(b)?.score??-1)-(resultFor(a)?.score??-1));
   for(const f of ranked){const r=resultFor(f);groups[attached.has(f.content_sha256)?'linked':r?.recommended===true?'direct':r?.supporting===true?'supporting':'excluded'].push(f);}
   const globalPending=rows.filter(f=>!results.has(f.id)&&!attached.has(f.content_sha256)&&f.index_state!=='unreadable').length;analyze.textContent=globalPending&&results.size?'استكمال تحليل محتوى المجلدات':!globalPending&&results.size?'عرض التحليل المحفوظ':'تحليل محتوى المجلدات';const pending=ranked.filter(f=>!resultFor(f)&&!attached.has(f.content_sha256)&&f.index_state!=='unreadable').length;const analyzed=ranked.filter(f=>resultFor(f)).length,unread=ranked.filter(f=>f.index_state==='unreadable'&&!attached.has(f.content_sha256)).length;
   summary.textContent=(pickerFolder?'ملفات المجلد الفريدة: ':'الملفات الفريدة: ')+ranked.length+' · تم تحليل: '+analyzed+' · مرشحة: '+groups.direct.length+' · مساندة: '+groups.supporting.length+' · مرتبطة: '+groups.linked.length+' · أخرى: '+groups.excluded.length+(pending?' · بانتظار التحليل: '+pending:'')+(unread?' (غير مقروءة: '+unread+')':'');
   const matches=f=>!q||(f.file_name+' '+f.relative_path+' '+folders.find(x=>x.id===f.folder_id)?.name).toLowerCase().includes(q);
   if(!groups.direct.length&&!groups.supporting.length)dom('p',list,pending&&analyzed?'لم تظهر ترشيحات في الدفعات المحللة؛ استكمل تحليل بقية الملفات.':analyzed?'لا توجد شواهد مرشحة أو مساندة وفق المؤشر. راجع الملفات الأخرى يدويًا أو أضف شواهد تثبت تنفيذ المطلوب، وأعد فهرسة الملفات التي تعذرت قراءتها.':'يمكنك مراجعة الملفات المحفوظة أدناه أو تحليل المحتوى لإظهار الشواهد المناسبة.');
   for(const [kind,label] of [['direct','الشواهد المرشحة'],['supporting','شواهد مساندة تحتاج استكمالًا'],['linked','شواهد مرتبطة مسبقًا']]){
    const filtered=groups[kind].filter(matches);if(!filtered.length)continue;dom('h3',list,label+' ('+filtered.length+')');for(const f of filtered)card(list,f,kind);
   }
   const otherMatches=groups.excluded.filter(matches);excludedTitle.textContent='الملفات الأخرى للمراجعة اليدوية ('+otherMatches.length+')';excluded.hidden=!otherMatches.length;more.hidden=!excluded.open||otherMatches.length<=othersLimit;
   if(excluded.open){for(const f of otherMatches.slice(0,othersLimit))card(excludedList,f,'excluded');if(otherMatches.length>othersLimit)meta(excludedList,'عرض '+othersLimit+' من '+otherMatches.length+' ملف.');}
   if(q&&!list.querySelector('article')&&!otherMatches.length)meta(list,'لا توجد ملفات مطابقة للبحث.');
   updateCount();
  }
  excluded.addEventListener('toggle',()=>{pickerOthers=excluded.open;render();});folderSelect.onchange=()=>{pickerFolder=folderSelect.value;othersLimit=50;render();};search.oninput=()=>{pickerQuery=search.value;othersLimit=50;render();};render();

 }
 await work(draw);
}
