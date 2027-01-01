// V68.16.1 - visible import progress and safe continuation for large folders. No OAuth token is persisted.
const BUCKET='sd-external-evidence', FOLDERS='sd_external_folders', FILES='sd_external_files', MAX_BYTES=50*1024*1024, MAX_TEXT=160000, MAX_PAGES=100;
const ALLOWED=/\.(pdf|docx|xlsx|pptx|png|jpe?g|webp|txt|csv)$/i;
export function driveFolderId(input){
 try{const u=new URL(input.trim());if(u.protocol!=='https:'||u.hostname!=='drive.google.com'||u.username||u.password||u.port)return null;const id=u.pathname.match(/\/folders\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1]||(u.pathname==='/open'?u.searchParams.get('id'):null);return /^[A-Za-z0-9_-]{10,180}$/.test(id||'')?id:null;}catch{return null;}
}
export function uniqueByHash(rows){
 const seen=new Set();return rows.filter(x=>{if(seen.has(x.content_sha256))return false;seen.add(x.content_sha256);return true;});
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
async function loadScript(src){if([...document.scripts].some(s=>s.src===src)&&window.google?.accounts?.oauth2)return;await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.async=true;s.onload=resolve;s.onerror=()=>reject(Error('تعذر تحميل خدمة Google'));document.head.append(s);});}
const GOOGLE_SCOPE='https://www.googleapis.com/auth/drive.readonly';
async function getDriveToken(clientId){
 if(!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId))throw Error('أدخل معرّف OAuth Client ID المعتمد للمنصة (ليس كلمة مرور أو مفتاحًا سريًا).');
 if(!window.google?.accounts?.oauth2)await loadScript('https://accounts.google.com/gsi/client');
 return new Promise((resolve,reject)=>{
  const api=window.google.accounts.oauth2;
  const client=api.initTokenClient({client_id:clientId,scope:GOOGLE_SCOPE,include_granted_scopes:false,callback:r=>{if(r.error||!r.access_token||!api.hasGrantedAllScopes(r,GOOGLE_SCOPE))reject(Error('لم تُمنح صلاحية قراءة Drive'));else resolve(r.access_token);},error_callback:()=>reject(Error('أغلق تسجيل الدخول أو تعذر الاتصال بـ Google'))});
  client.requestAccessToken({prompt:'consent'});
 });
}
async function driveFetch(path,token,params={}){
 const u=new URL('https://www.googleapis.com/drive/v3/'+path);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
 const r=await fetch(u,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(60000)});
 if(!r.ok)throw Error(r.status===401?'انتهت صلاحية Google، أعد الاتصال.':r.status===403?'لا توجد صلاحية قراءة أو تنزيل الملف من Drive.':'تعذر قراءة Drive ('+r.status+').');return r;
}
async function listDrive(root,token){
 const rootInfo=await (await driveFetch('files/'+root,token,{fields:'id,name,mimeType,trashed',supportsAllDrives:'true'})).json();
 if(rootInfo.trashed||rootInfo.mimeType!=='application/vnd.google-apps.folder')throw Error('الرابط لا يشير إلى مجلد Drive متاح.');
 const out=[],queue=[{id:root,path:[],depth:0}],seen=new Set();let skipped=0;
 while(queue.length){const f=queue.shift();if(seen.has(f.id))continue;seen.add(f.id);if(f.depth>30||seen.size>1000)throw Error('هيكل المجلد كبير جدًا؛ قسّمه إلى مجلدات أصغر.');
  let next;do{const q={q:"'"+f.id+"' in parents and trashed = false",fields:'nextPageToken,files(id,name,mimeType,size,modifiedTime,md5Checksum)',pageSize:'1000',supportsAllDrives:'true',includeItemsFromAllDrives:'true'};if(next)q.pageToken=next;const result=await(await driveFetch('files',token,q)).json();next=result.nextPageToken;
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
const MATCH_ENGINE='V68.16-content-features-3';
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

// All active folders; no top-N truncation. Prefer the most readable copy of identical content.
export function nominationFiles(files){
 const quality={read:2,partial:1,unreadable:0};
 return uniqueByHash([...files].sort((a,b)=>(quality[b.index_state]??0)-(quality[a.index_state]??0)));
}
export const MATCH_BATCH_SIZE=15;
export async function analyzeExternalBatches({db,schoolId,element,files,attached=new Set(),onProgress=()=>{},shouldStop=()=>false}){
 const ready=nominationFiles(files).filter(f=>f.present&&f.index_state!=='unreadable'&&!attached.has(f.content_sha256));
 if(!String(element.details||'').trim())throw Error('لا توجد أمثلة وتفاصيل معتمدة لهذا المؤشر.');
 const results=await savedExternalResults(db,schoolId,element,ready);
 const pending=ready.filter(f=>!results.has(f.id));
 let error=null;
 onProgress(results.size,ready.length);
 for(let i=0;i<pending.length&&!shouldStop();i+=MATCH_BATCH_SIZE){
  const batch=pending.slice(i,i+MATCH_BATCH_SIZE);
  try{
   const data=check(await db.functions.invoke('sd-external-match-v6816',{body:{school_id:schoolId,element_id:element.id,file_ids:batch.map(f=>f.id)}}));
   if(!data?.success||data.version!==MATCH_ENGINE)throw Error(data?.error||'نسخة محرك الترشيح غير متوافقة.');
   const byId=new Map((data.results||[]).map(r=>[r.file_id,r]));
   if(batch.some(f=>{const r=byId.get(f.id);return !r||r.engine_version!==MATCH_ENGINE||r.indexed_at!==f.indexed_at||r.content_sha256!==f.content_sha256;}))throw Error('لم تكتمل نتائج الدفعة أو تغيرت الملفات.');
   for(const f of batch)results.set(f.id,byId.get(f.id));
   onProgress(results.size,ready.length);
  }catch(e){error=e?.message||'تعذر تحليل الدفعة';break;}
 }
 return {results,total:ready.length,remaining:ready.length-results.size,error};
}
export async function openExternalEvidence({db,schoolId,userId,element,goBack,afterLink,clientIdDefault=''}){
 const d=dom('dialog',document.body);d.className='bridge-picker';d.setAttribute('aria-label','المجلدات الخارجية للشواهد');
 const head=dom('div',d);head.className='bridge-dialoghead';const ht=dom('div',head);dom('h2',ht,'المجلدات الخارجية للشواهد');if(element)meta(ht,element.title);const close=button(head,goBack||'إغلاق',()=>d.close());
 const progressBox=dom('section',d);progressBox.style.cssText='flex:0 0 auto;padding:8px 14px;background:#eaf5ee;border-bottom:1px solid #c8ded2;color:#143f35;display:grid;gap:5px';
 const status=dom('div',progressBox,'جارٍ تحميل المجلدات المرتبطة…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.style.cssText='white-space:normal;overflow-wrap:anywhere;font-size:14px;font-weight:600;line-height:1.45';
 const bar=dom('progress',progressBox);bar.style.cssText='width:100%;height:12px;accent-color:#176b59';bar.hidden=true;bar.setAttribute('aria-label','تقدم استيراد الملفات');
 const stop=button(progressBox,'إيقاف آمن بعد العملية الحالية',()=>{stopRequested=true;stop.disabled=true;stop.textContent='جارٍ الإيقاف الآمن…';});stop.hidden=true;stop.style.cssText='justify-self:start;font-size:13px;padding:5px 12px';
 const body=dom('div',d);body.className='bridge-dialogbody';const manage=panel(body);dom('h3',manage,'إضافة مجلد جديد');
 const name=field(manage,'اسم المجلد');name.maxLength=180;
 const local=field(manage,'مجلد من الجهاز','file');local.multiple=true;local.setAttribute('webkitdirectory','');local.setAttribute('directory','');const localCount=meta(manage,'لم يتم اختيار مجلد بعد.');local.onchange=()=>{if(!name.value.trim()&&local.files.length)name.value=local.files[0].webkitRelativePath.split('/')[0];localCount.textContent=local.files.length?'تم اختيار '+local.files.length+' ملف. اضغط إضافة لبدء الاستيراد.':'لم يتم اختيار مجلد بعد.';};
 meta(manage,'اختر مجلدًا مصرحًا به فقط. تُحفظ الملفات بصورة خاصة ضمن المدرسة. الحد 50 MB لكل ملف.');
 button(manage,'إضافة المجلد المحلي',()=>work(async()=>{const chosen=[...local.files];if(!chosen.length)throw Error('اختر مجلدًا من الجهاز.');if(!name.value.trim())throw Error('أدخل اسم المجلد.');
  const title=name.value.trim();const same=folders.filter(f=>f.kind==='local'&&f.name===title&&!f.last_sync_at);let folder,resume=false;
  if(same.length>1)throw Error('يوجد أكثر من مجلد بنفس الاسم لم يكتمل. اختر المجلد المطلوب من القائمة لاستكماله، أو استخدم اسمًا آخر.');
  if(same.length===1){if(!confirm('يوجد مجلد غير مكتمل بهذا الاسم. هل تريد استكماله من المجلد نفسه دون تكرار الملفات المحفوظة؟'))return;folder=same[0];resume=true;}
  else{status.textContent='جارٍ إنشاء سجل المجلد…';folder=check(await db.from(FOLDERS).insert({name:title,kind:'local',school_id:schoolId,created_by:userId}).select().single());}
  await importFiles(folder,chosen.map(f=>({path:f.webkitRelativePath.split('/').slice(1).join('/')||f.name,file:f})),null,0,resume);local.value='';name.value='';localCount.textContent='لم يتم اختيار مجلد بعد.';await draw();
 }));
 const driveBox=dom('details',manage);dom('summary',driveBox,'إضافة مجلد Google Drive');driveBox.addEventListener('toggle',()=>{if(driveBox.open&&!window.google?.accounts?.oauth2)void loadScript('https://accounts.google.com/gsi/client').catch(()=>{});},{once:true});const driveUrl=field(driveBox,'رابط المجلد','url');driveUrl.placeholder='https://drive.google.com/drive/folders/…';const clientId=field(driveBox,'معرّف OAuth المعتمد للمنصة (Client ID)');clientId.placeholder='…apps.googleusercontent.com';clientId.value=clientIdDefault||localStorage.getItem('sd-drive-client-id:'+schoolId)||'';
 meta(driveBox,'يتطلب إعداد Google Drive API وOAuth لتطبيق الويب. يُستخدم تصريح قراءة مؤقت من حساب Google، ولا تحفظ المنصة الرمز. لا تجعل المجلد عامًا. تتم المزامنة بإذن المستخدم عند الطلب.');
 button(driveBox,'إضافة وربط المجلد',()=>work(async()=>{const id=driveFolderId(driveUrl.value);if(!id)throw Error('أدخل رابط مجلد Google Drive صالحًا.');if(!name.value.trim())throw Error('أدخل اسم المجلد.');const token=await tokenForDrive();const listing=await listDrive(id,token);const folder=check(await db.from(FOLDERS).insert({name:name.value.trim(),kind:'drive',drive_id:id,school_id:schoolId,created_by:userId}).select().single());await importFiles(folder,listing.out.map(x=>({path:x.path,drive:x})),token,listing.skipped);driveUrl.value='';name.value='';await draw();}));
 meta(body,'يقوم الفهرس بقراءة النص من المحتوى. الملفات والصور نفسها لا ترسل إلى نموذج الذكاء؛ تُرسل فقط خصائص تعليمية منضبطة وعبارات واردة في المؤشر العام. الدرجات تقديرية داخلية ولا تثبت تحقق المؤشر.');
 const collections=panel(body);const pick=element?panel(body):null;if(pick){pick.classList.add('sd-external-pick');body.insertBefore(pick,manage);const style=dom('style',d);style.textContent='.sd-external-pick .sd-external-summary{background:#edf7f2;padding:12px;border:1px solid #c4d9d2;border-radius:8px;font-weight:600}.sd-external-pick .sd-external-score{font-weight:700;color:#155c48}.sd-external-pick .sd-external-support{color:#855315}.sd-external-pick .bridge-sourcecard{overflow-wrap:anywhere}.sd-external-pick input[type=search]{width:100%;box-sizing:border-box}';}let busy=false,stopRequested=false,folders=[],files=[],results=new Map(),selected=new Set();
 d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});d.addEventListener('close',()=>{d.remove();void releaseOCR();},{once:true});d.showModal();
 async function work(fn){if(busy||!d.open)return;busy=true;stopRequested=false;const controls=[...d.querySelectorAll('button,input')];const prior=controls.map(n=>n.disabled);controls.forEach(n=>n.disabled=true);status.textContent='جارٍ تنفيذ الطلب…';await pause();try{await fn();if(status.textContent==='جارٍ تنفيذ الطلب…')status.textContent='جاهز — اختر مجلدًا أو تابع العمل.';}catch(e){status.textContent=e?.message||String(e);}finally{bar.hidden=true;stop.hidden=true;stopRequested=false;busy=false;controls.forEach((n,i)=>{if(n.isConnected)n.disabled=prior[i];});close.disabled=false;await releaseOCR();}}
 async function tokenForDrive(){const value=clientId.value.trim();const t=await getDriveToken(value);localStorage.setItem('sd-drive-client-id:'+schoolId,value);return t;}
 async function importFiles(folder,items,token=null,skipped=0,resume=false){
  bar.hidden=false;bar.max=Math.max(items.length,1);bar.value=0;stop.hidden=false;stop.disabled=false;stop.textContent='إيقاف آمن بعد العملية الحالية';
  status.textContent='جارٍ التحقق من الملفات المحفوظة في '+folder.name+'…';
  const existing=await rows(db,FILES,q=>q.eq('school_id',schoolId).eq('folder_id',folder.id),fileCols);
  const map=new Map(existing.map(f=>[f.relative_path,f]));const seen=new Set();let imported=0,same=0,errors=0,unread=0,stopped=false,processed=0,lastError='';
  for(let i=0;i<items.length;i++){
   if(stopRequested){stopped=true;break;}
   const x=items[i];
   const report=stage=>{if(stopRequested)throw new ImportPaused();status.textContent='الملف '+(i+1)+' / '+items.length+' — '+stage+' | '+imported+' محفوظ جديد، '+same+' محفوظ سابقًا، '+skipped+' مستبعد، '+errors+' خطأ';};
   try{
    report('التحقق من الملف');
    if(!x.path||x.path.length>800||seen.has(x.path)){skipped++;continue;}seen.add(x.path);
    if(!ALLOWED.test(x.file?.name||x.drive?.name||'')||(x.file&&(!x.file.size||x.file.size>MAX_BYTES))){skipped++;continue;}
    report('قراءة الملف والتحقق من حجمه');const f=x.file||await downloadDrive(x.drive,token);if(!f.size||f.size>MAX_BYTES||f.name.length>255)throw Error('ملف غير صالح');
    report('التحقق من البصمة ومنع التكرار');const hash=await digest(f),old=map.get(x.path);
    if(old?.content_sha256===hash&&(old.index_state==='read'||(resume&&old.index_state==='partial'))){if(!old.present)check(await db.from(FILES).update({present:true}).eq('school_id',schoolId).eq('id',old.id));same++;continue;}
    const parsed=await extract(f,report);if(parsed.index_state==='unreadable')unread++;report('رفع الملف وحفظ الفهرس');
    const object=old?.content_sha256===hash?old.object_path:schoolId+'/'+folder.id+'/'+crypto.randomUUID()+'.'+ext(f.name);
    if(old?.content_sha256!==hash)check(await db.storage.from(BUCKET).upload(object,f,{contentType:f.type||'application/octet-stream',upsert:false}));
    check(await db.from(FILES).upsert({school_id:schoolId,folder_id:folder.id,relative_path:x.path,file_name:f.name,drive_file_id:x.drive?.id||null,content_sha256:hash,object_path:object,mime_type:f.type||'application/octet-stream',file_size:f.size,...parsed,present:true,indexed_at:new Date().toISOString()},{onConflict:'school_id,folder_id,relative_path'}));imported++;
   }catch(e){if(e instanceof ImportPaused){stopped=true;break;}errors++;lastError=e?.message||'خطأ';status.textContent='تعذر ملف ('+(i+1)+'): '+lastError;}
   finally{if(!stopped){processed=i+1;bar.value=processed;}}
   await pause();
  }
  // A complete successful listing may flag missing files, never removes prior linked evidence.
  if(!errors&&!stopped&&!stopRequested&&!resume){for(const old of existing.filter(v=>v.present&&!seen.has(v.relative_path)))check(await db.from(FILES).update({present:false}).eq('school_id',schoolId).eq('id',old.id));}
  if(!errors&&!stopped&&!stopRequested)check(await db.from(FOLDERS).update({last_sync_at:new Date().toISOString()}).eq('school_id',schoolId).eq('id',folder.id));
  results.clear();selected.clear();status.textContent=(stopped||stopRequested?'توقف الاستيراد بأمان عند '+processed+' / '+items.length+'. استكمله من المجلد المرتبط نفسه. ':'انتهى الاستيراد: ')+imported+' مفهرس/مرفوع، '+same+' دون تغيير، '+unread+' غير مقروء، '+skipped+' مستبعد، '+errors+' خطأ.'+(lastError?' آخر خطأ: '+lastError:'')+' الملفات غير المقروءة لا تُرشح تلقائيًا.';
 }
 async function draw(){
  folders=await rows(db,FOLDERS,q=>q.eq('school_id',schoolId).eq('archived',false),'id,name,kind,drive_id,last_sync_at');
  files=(await rows(db,FILES,q=>q.eq('school_id',schoolId).eq('present',true),fileCols)).filter(f=>folders.some(c=>c.id===f.folder_id));
  collections.replaceChildren();dom('h3',collections,'المجلدات المرتبطة ('+folders.length+')');
  if(!folders.length)meta(collections,'لا توجد مجلدات خارجية بعد.');
  for(const f of folders){const item=dom('article',collections);item.className='bridge-linked-row';dom('strong',item,f.name+' · '+(f.kind==='drive'?'Google Drive':'محلي'));const a=files.filter(x=>x.folder_id===f.id);if(!f.last_sync_at)meta(item,'الاستيراد لم يكتمل بعد؛ يمكنك استكماله من المجلد نفسه.');meta(item,a.length+' ملف · '+a.filter(x=>x.index_state==='read').length+' مقروء بالكامل · '+a.filter(x=>x.index_state==='partial').length+' قراءة جزئية · '+a.filter(x=>x.index_state==='unreadable').length+' غير مقروء');
   if(f.kind==='drive')button(item,'تحديث من Drive',()=>work(async()=>{const token=await tokenForDrive(),listing=await listDrive(f.drive_id,token);await importFiles(f,listing.out.map(x=>({path:x.path,drive:x})),token,listing.skipped);await draw();}));
   else{const inp=field(item,'إعادة اختيار المجلد نفسه لتحديثه','file');inp.setAttribute('webkitdirectory','');inp.multiple=true;button(item,f.last_sync_at?'تحديث الملفات':'استكمال استيراد المجلد',()=>work(async()=>{const a=[...inp.files];if(!a.length)throw Error('اختر المجلد أولًا.');if(!confirm('هل اخترت المجلد الأصلي نفسه بالكامل؟ لا تحذف الشواهد المرتبطة سابقًا.'))return;await importFiles(f,a.map(x=>({path:x.webkitRelativePath.split('/').slice(1).join('/')||x.name,file:x})),null,0,!f.last_sync_at);await draw();}));}
   button(item,'أرشفة المجلد',()=>work(async()=>{if(!confirm('إيقاف ترشيح محتويات المجلد؟ لا تحذف الملفات أو الشواهد المرتبطة سابقًا.'))return;check(await db.from(FOLDERS).update({archived:true}).eq('school_id',schoolId).eq('id',f.id));results.clear();selected.clear();await draw();})).className='secondary';
  }
  if(pick){try{results=await savedExternalResults(db,schoolId,element,nominationFiles(files));}catch{results.clear();}await drawPicker();}
 }
 async function drawPicker(){
  pick.replaceChildren();dom('h3',pick,'الترشيح الذكي للشواهد');meta(pick,'المؤشر: '+element.title);
  const rows=nominationFiles(files),existing=check(await db.from('sd_evidence').select('external_content_sha256,title,file_name,file_path,file_size').eq('school_id',schoolId).eq('element_id',element.id))||[];
  const attached=new Set(existing.map(x=>x.external_content_sha256).filter(Boolean));for(const h of attached)selected.delete(h);
  meta(pick,'المرجع الرسمي: اسم المؤشر وأمثلته وتفاصيله المعتمدة — المطابقة مع محتوى الملفات، لا عناوينها.');
  const analyze=button(pick,'تحليل محتوى المجلدات',()=>work(async()=>{
   bar.hidden=false;stop.hidden=false;stop.disabled=false;stop.textContent='إيقاف آمن بعد الدفعة الحالية';
   const r=await analyzeExternalBatches({db,schoolId,element,files:rows,attached,shouldStop:()=>stopRequested,onProgress:(done,total)=>{bar.max=Math.max(total,1);bar.value=done;status.textContent='التحليل الذكي من '+folders.length+' مجلد: '+done+' / '+total;}});
   results=r.results;selected.clear();
   const direct=[...results.values()].filter(x=>x.recommended).length,support=[...results.values()].filter(x=>x.supporting&&!x.recommended).length;
   status.textContent='تم تحليل '+results.size+' / '+r.total+' ملف — '+direct+' مرشح، '+support+' مساند. '+(r.remaining?'متبقي '+r.remaining+' ملف؛ '+(r.error?'تعذر إكمال الدفعة: '+r.error+'؛ ':'')+'استكمل التحليل دون إعادة الدفعات المحفوظة.':'اكتمل تحليل الملفات المقروءة؛ راجع النتائج قبل الربط.');
   await drawPicker();
  }));analyze.disabled=!rows.some(x=>x.index_state!=='unreadable'&&!attached.has(x.content_sha256));
  const summary=dom('p',pick);summary.className='sd-external-summary';
  const search=field(pick,'البحث داخل النتائج','search');search.placeholder='اسم الملف أو المجلد';
  const list=dom('div',pick),excluded=dom('details',pick),excludedTitle=dom('summary',excluded),excludedList=dom('div',excluded);
  const count=meta(pick,'');const reviewLabel=dom('label',pick);reviewLabel.className='sd-external-review';const review=dom('input',reviewLabel);review.type='checkbox';reviewLabel.append(document.createTextNode('راجعت محتوى الشواهد المحددة وتأكدت من ارتباطها بالمؤشر والمدرسة والفترة.'));
  const link=button(pick,'ربط الشواهد المحددة (خاصة)',()=>work(async()=>{
   if(!selected.size||!review.checked)throw Error('حدد الشواهد وأكد مراجعتها.');
   let ok=0,failed=0;
   for(const f of rows.filter(x=>selected.has(x.content_sha256)&&!attached.has(x.content_sha256))){
    let uploaded=null;try{const blob=check(await db.storage.from(BUCKET).download(f.object_path));const actual=await digest(blob);if(actual!==f.content_sha256)throw Error('تغير الملف؛ أعد فهرسته');let duplicate=false;for(const old of existing.filter(x=>x.file_path&&Number(x.file_size)===Number(f.file_size))){try{const prior=check(await db.storage.from('sd-documents').download(old.file_path));if(await digest(prior)===actual){duplicate=true;break;}}catch{}}if(duplicate){selected.delete(f.content_sha256);failed++;continue;}uploaded=schoolId+'/'+crypto.randomUUID()+'.'+ext(f.file_name);check(await db.storage.from('sd-documents').upload(uploaded,blob,{contentType:f.mime_type,upsert:false}));
     const r=results.get(f.id),folder=folders.find(x=>x.id===f.folder_id);const description=['المصدر: مجلد خارجي — '+folder.name,'مسار الملف: '+f.relative_path,r?.score!=null?'درجة ملاءمة داخلية تقديرية: '+r.score+'/100':null,r?.reason?(r.recommended?'سبب الترشيح: ':r.supporting?'شاهد مساند يحتاج استكمالًا: ':'غير مرشح آليًا؛ اختيار يدوي: ')+r.reason:null,'تمت مراجعة الشاهد يدويًا قبل الربط.'].filter(Boolean).join('\n');
     check(await db.from('sd_evidence').insert({school_id:schoolId,element_id:element.id,created_by:userId,title:f.file_name,description,is_published:false,url:null,file_path:uploaded,file_name:f.file_name,file_type:f.mime_type,file_size:f.file_size,external_content_sha256:f.content_sha256}));uploaded=null;selected.delete(f.content_sha256);ok++;
    }catch(e){failed++;if(uploaded)await db.storage.from('sd-documents').remove([uploaded]);}
   }
   status.textContent='تم ربط '+ok+' شاهد؛ '+failed+' لم يُربط (تكرار أو تعذر الحفظ). يمكن متابعة اختيار شواهد أخرى.';if(ok&&afterLink){try{await afterLink(ok);}catch{status.textContent+=' تعذر تحديث ملخص العنصر.';}}await drawPicker();
  }));
  const updateCount=()=>{count.textContent='المحدد للربط: '+selected.size+' شاهد';};
  function card(parent,f,kind){
    const r=results.get(f.id),folder=folders.find(x=>x.id===f.folder_id);
    const row=dom('article',parent);row.className='bridge-sourcecard';row.dataset.kind=kind;
    const lbl=dom('label',row);lbl.className='bridge-source-title';const c=dom('input',lbl);c.type='checkbox';c.checked=selected.has(f.content_sha256)||attached.has(f.content_sha256);c.disabled=attached.has(f.content_sha256);dom('strong',lbl,f.file_name);
    c.onchange=()=>{if(c.checked){if(kind==='excluded'&&!confirm('هذا الملف غير مرشح آليًا. هل راجعت محتواه يدويًا؟')){c.checked=false;return;}if(kind==='supporting'&&!confirm('هذا شاهد مساند يحتاج استكمالًا، ولا يثبت تحقق المؤشر وحده. هل راجعت محتواه؟')){c.checked=false;return;}selected.add(f.content_sha256);}else selected.delete(f.content_sha256);review.checked=false;updateCount();};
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
    button(row,'معاينة الملف',()=>work(async()=>{const signed=check(await db.storage.from(BUCKET).createSignedUrl(f.object_path,300));const preview=dom('dialog',document.body);button(preview,'إغلاق',()=>preview.close());const a=dom('a',preview,'فتح الملف الأصلي الخاص (الرابط صالح لخمس دقائق)');a.href=signed.signedUrl;a.target='_blank';a.rel='noopener noreferrer';preview.addEventListener('close',()=>preview.remove(),{once:true});preview.showModal();}));
  }
  function render(){
   list.replaceChildren();excludedList.replaceChildren();const q=search.value.trim().toLowerCase();
   const groups={direct:[],supporting:[],linked:[],excluded:[]};
   const ranked=[...rows].sort((a,b)=>(results.get(b.id)?.score??-1)-(results.get(a.id)?.score??-1));
   for(const f of ranked){const r=results.get(f.id);groups[attached.has(f.content_sha256)?'linked':r?.recommended===true?'direct':r?.supporting===true?'supporting':'excluded'].push(f);}
   const pending=ranked.filter(f=>!results.has(f.id)&&!attached.has(f.content_sha256)&&f.index_state!=='unreadable').length;analyze.textContent=pending&&results.size?'استكمال تحليل محتوى المجلدات':!pending&&results.size?'عرض التحليل المحفوظ':'تحليل محتوى المجلدات';const analyzed=ranked.filter(f=>results.has(f.id)).length,unread=ranked.filter(f=>f.index_state==='unreadable'&&!attached.has(f.content_sha256)).length;
   summary.textContent='المجلدات: '+folders.length+' · الملفات الفريدة: '+rows.length+' · تم تحليل: '+analyzed+' · مرشحة: '+groups.direct.length+' · مساندة: '+groups.supporting.length+' · مرتبطة: '+groups.linked.length+' · أخرى: '+groups.excluded.length+(pending?' · بانتظار التحليل: '+pending:'')+(unread?' (غير مقروءة: '+unread+')':'');
   const matches=f=>!q||(f.relative_path+' '+folders.find(x=>x.id===f.folder_id)?.name).toLowerCase().includes(q);
   if(!groups.direct.length&&!groups.supporting.length)dom('p',list,pending?'لم يكتمل تحليل المجلدات؛ استكمل تحليل بقية الملفات.':analyzed?'لا توجد شواهد مرشحة أو مساندة وفق المؤشر. لم تُعرض الملفات المستبعدة؛ أضف شواهد تثبت تنفيذ المطلوب أو أعد فهرسة الملفات التي تعذرت قراءتها.':'اضغط تحليل محتوى المجلدات لعرض الشواهد المناسبة فقط.');
   for(const [kind,label] of [['direct','الشواهد المرشحة'],['supporting','شواهد مساندة تحتاج استكمالًا'],['linked','شواهد مرتبطة مسبقًا']]){
    const filtered=groups[kind].filter(matches);if(!filtered.length)continue;dom('h3',list,label+' ('+filtered.length+')');for(const f of filtered)card(list,f,kind);
   }
   excludedTitle.textContent='عرض الملفات الأخرى للمراجعة الاختيارية ('+groups.excluded.length+')';excluded.hidden=!groups.excluded.length;
   if(excluded.open){for(const f of groups.excluded.filter(matches))card(excludedList,f,'excluded');}
   if(q&&!list.querySelector('article')&&!excluded.open)meta(list,'لا توجد نتائج مرشحة تطابق البحث.');
   updateCount();
  }
  excluded.addEventListener('toggle',()=>{if(excluded.open){render();}else excludedList.replaceChildren();});search.oninput=render;render();

 }
 await work(draw);
}

// V71 – an evidence gap is not equivalent to an unreachable source.
export const GAP_SOURCES=['plan','tamkeen','manual','external','linked','other'];
export function classifyEvidenceGap(states){
 if(GAP_SOURCES.some(k=>states[k]==='found'))return 'found';
 return GAP_SOURCES.every(k=>states[k]==='none')?'reviewed_gap':'unverified_gap';
}
export async function readExternalGapCoverage({db,schoolId,element}){
 const folders=await rows(db,FOLDERS,q=>q.eq('school_id',schoolId).eq('archived',false),'id,last_sync_at');
 const folderIds=new Set(folders.map(f=>f.id));
 const files=nominationFiles((await rows(db,FILES,q=>q.eq('school_id',schoolId).eq('present',true),fileCols)).filter(f=>folderIds.has(f.folder_id)));
 const readable=files.filter(f=>f.index_state==='read'),partial=files.filter(f=>f.index_state==='partial').length,unreadable=files.length-readable.length-partial;
 const results=await savedExternalResults(db,schoolId,element,files);
 const pending=readable.filter(f=>!results.has(f.id)).length,candidates=[...results.values()].filter(r=>r.recommended===true||r.supporting===true).length,incomplete=folders.filter(f=>!f.last_sync_at).length;
 // Only automatic absence when every linked folder is fully synced, all contents
 // fully read and matched against the current reference, and zero candidates.
 return {folders:folders.length,files:files.length,candidates,pending,partial,unreadable,incomplete,complete:!!folders.length&&!incomplete&&!partial&&!unreadable&&!pending};
}
const GAP_LABELS={plan:'الخطة التشغيلية',tamkeen:'تمكين معلم والتقارير الحية',manual:'دليل المعايير والمؤشرات',external:'المجلدات الخارجية',linked:'الشواهد المرتبطة سابقًا',other:'مصادر أخرى غير مرتبطة إلكترونيًا'};
const GAP_CHOICES=[['review','تحتاج مراجعة'],['none','تمت المراجعة: لا يوجد شاهد مناسب'],['found','يوجد شاهد مناسب'],['unavailable','تعذر الوصول أو التحقق']];
export async function openEvidenceGapProposal({db,schoolId,element,context={},canUse=()=>false,goBack='العودة إلى المصادر'}){
 if(!canUse())throw Error('لا توجد صلاحية');
 const d=dom('dialog',document.body);d.className='bridge-picker';d.setAttribute('aria-label','مقترح شاهد للاستكمال');
 const head=dom('div',d);head.className='bridge-dialoghead';dom('h2',head,'مقترح شاهد للاستكمال');const close=button(head,goBack,()=>d.close());
 const body=dom('div',d);body.className='bridge-dialogbody';
 const reference=panel(body);dom('h3',reference,'المرجع المعتمد');dom('strong',reference,element.title);dom('p',reference,element.details||'لا توجد أمثلة وتفاصيل معتمدة.');
 const coverage=panel(body);dom('h3',coverage,'حالة مراجعة المصادر');
 meta(coverage,'ترشيحات البيانات الوصفية تحتاج مراجعة المحتوى. تعذر الوصول لا يعني عدم وجود شاهد.');
 const states={},selects={},notes={};let busy=false,loading=true;
 const descriptions={
  plan:context.planAvailable?'متاح للمراجعة؛ نتائج الترشيح الوصفي ليست فحصًا للمحتوى.':'الربط الإلكتروني غير متاح؛ يمكن مراجعة المصدر خارجيًا.',
  tamkeen:context.tamkeenAvailable===false?'تعذر التحقق من تمكين؛ يمكن مراجعته مباشرة عند توفر الصلاحية.':'راجع التقارير الحية وسائر شواهد تمكين المتاحة.',
  manual:context.manualAvailable?'راجع محتوى روابط دليل المعايير، وليس تطابق العنوان فقط.':'لا يوجد ربط بالدليل لهذا المؤشر والمدرسة؛ يمكن مراجعة الدليل خارجيًا.',
  external:'جارٍ قراءة حالة التحليل المحفوظ…',
  linked:context.linkedKnown?'عدد الشواهد المرتبطة: '+context.linkedCount+' · قيد المراجعة: '+context.pendingCount:'تعذر التحقق من الشواهد المرتبطة.',
  other:'تأكد من عدم وجود شاهد مناسب خارج المصادر المرتبطة.'
 };
 for(const k of GAP_SOURCES){
  const row=dom('section',coverage);row.style.cssText='border-top:1px solid #d7e5df;padding:9px 0';const label=dom('label',row,GAP_LABELS[k]+' — ');label.style.cssText='display:grid;gap:5px;font-weight:600';
  const sel=dom('select',label);sel.dataset.gapSource=k;sel.style.cssText='max-width:100%;font:inherit;font-weight:400;padding:8px';
  for(const [v,t] of GAP_CHOICES){const o=dom('option',sel,t);o.value=v;}
  let init='review';
  if((k==='plan'&&!context.planAvailable)||(k==='tamkeen'&&context.tamkeenAvailable===false)||(k==='manual'&&!context.manualAvailable)||(k==='linked'&&!context.linkedKnown))init='unavailable';
  if(k==='linked'&&context.linkedKnown&&context.linkedCount===0&&context.pendingCount===0)init='none';
  sel.value=init;states[k]=init;selects[k]=sel;notes[k]=meta(row,descriptions[k]);
  sel.onchange=()=>{states[k]=sel.value;resultBox.replaceChildren();render();};
 }
 const action=panel(body);const stateText=dom('p',action);stateText.setAttribute('role','status');
 const generate=button(action,'إنشاء مقترح ذكي',async()=>{
  if(busy||loading||!canUse()||classifyEvidenceGap(states)==='found'||!String(element.details||'').trim())return;
  const state=classifyEvidenceGap(states);busy=true;resultBox.replaceChildren();render();
  stateText.textContent='جارٍ إعداد مقترح من اسم المؤشر وأمثلته وتفاصيله…';
  try{
   const data=check(await db.functions.invoke('sd-evidence-gap-v71',{body:{school_id:schoolId,element_id:element.id}}));
   if(!d.open||!canUse())return;
   if(!data?.success||data.school_id!==schoolId||data.element_id!==element.id||data.basis!=='official_criterion'||data.draft_only!==true)throw Error('لم تصل نتيجة مقترح موثوقة');
   const p=data.proposal;
   if(!p?.title||!p.reason||!p.responsible||![p.practice,p.documents,p.fields].every(v=>Array.isArray(v)&&v.length&&v.every(x=>typeof x==='string')))throw Error('المقترح غير مكتمل');
   dom('h3',resultBox,p.title);meta(resultBox,state==='reviewed_gap'?'مقترح استكمال بعد مراجعة المصادر؛ ليس شاهدًا معتمدًا.':'مقترح مبدئي — لا يمكن الجزم بعدم توفر شاهد لأن بعض المصادر لم تُستكمل مراجعتها.');
   dom('strong',resultBox,'سبب الاقتراح وفق المرجع');dom('p',resultBox,p.reason);
   dom('strong',resultBox,'الممارسة المقترحة');const actions=dom('ol',resultBox);for(const step of p.practice)dom('li',actions,step);
   dom('strong',resultBox,'المستندات المطلوبة بعد الممارسة الفعلية');const docs=dom('ul',resultBox);for(const item of p.documents)dom('li',docs,item);
   dom('p',resultBox,'الجهة المقترحة: '+p.responsible);
   const draft='مسودة نموذج استكمال — ليست شاهدًا منفذًا\n'+p.title+'\nالمؤشر: '+element.title+'\nالجهة المقترحة: '+p.responsible+'\n\n'+[...new Set(['اسم المدرسة','تاريخ التنفيذ الفعلي','المسؤول عن التنفيذ',...p.fields,'المرفقات الفعلية','مراجعة المسؤول'])].map(x=>x+': __________________').join('\n');
   dom('h3',resultBox,'نموذج فارغ قابل للتعبئة');const area=dom('textarea',resultBox);area.value=draft;area.rows=10;area.style.cssText='width:100%;font:inherit;line-height:1.6;box-sizing:border-box';
   button(resultBox,'تنزيل مسودة النموذج',()=>{const url=URL.createObjectURL(new Blob([area.value],{type:'text/plain;charset=utf-8'}));const a=dom('a',d);a.href=url;a.download='tamkeen-evidence-draft.txt';a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);});
   meta(resultBox,'لا يُضاف هذا النموذج إلى الشواهد. بعد التنفيذ والتوثيق، استخدم عملية الربط والمراجعة المعتادة.');
  }catch(err){if(d.open)dom('p',resultBox,'تعذر إنشاء المقترح الذكي: '+(err?.message||String(err)));}
  finally{busy=false;if(d.open)render();}
 });
 const resultBox=panel(body);resultBox.dataset.gapResult='true';
 function render(){
  const state=classifyEvidenceGap(states);
  stateText.textContent=loading?'جارٍ التحقق من حالة المجلدات…':state==='found'?'يوجد شاهد مناسب؛ راجع الشاهد الموجود بدل إنشاء بديل.':state==='reviewed_gap'?'تمت مراجعة جميع المصادر بحسب تأكيدك ولم يتوفر شاهد مناسب.':'لم تكتمل مراجعة جميع المصادر؛ يمكن إعداد مقترح مبدئي فقط.';
  generate.textContent=state==='reviewed_gap'?'إنشاء مقترح ذكي للاستكمال':'إنشاء مقترح مبدئي';
  generate.disabled=busy||loading||state==='found'||!String(element.details||'').trim()||!canUse();
  for(const sel of Object.values(selects))sel.disabled=busy||loading;
 }
 d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();render();
 try{
  const x=await readExternalGapCoverage({db,schoolId,element});
  if(!d.open||!canUse())return;
  notes.external.textContent='المجلدات: '+x.folders+' · الملفات الفريدة: '+x.files+' · مرشحة أو مساندة: '+x.candidates+' · لم تُحلل بالكامل: '+(x.pending+x.partial+x.unreadable)+(x.incomplete?' · مجلدات غير مكتملة: '+x.incomplete:'');
  states.external=x.complete&&x.candidates===0?'none':'review';selects.external.value=states.external;
 }catch{states.external='unavailable';selects.external.value='unavailable';notes.external.textContent='تعذر التحقق من نتائج تحليل المجلدات؛ لا يُعد ذلك غيابًا للشاهد.';}
 finally{loading=false;if(d.open)render();}
}
