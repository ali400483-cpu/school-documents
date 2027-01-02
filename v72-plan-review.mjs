// V72 review-only panel over existing, authenticated V71 reads.
// V72.2: searchable library, private file preview by explicit action. No import, analysis invocation, writes or public sharing.
import {readLegacyProgramCandidates} from './docs/evidence-library/legacy-program-candidates.mjs';
import {uniqueByHash,validExternalResults,MATCH_ENGINE} from './external-evidence-v6816.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha=/^[0-9a-f]{64}$/;
const goodTitle=x=>typeof x==='string'&&x.trim()&&x.length<=1000;
const boundedText=(v,max=1800)=>typeof v==='string'?v.trim().slice(0,max):'';
const kindOrder={external_candidate:0,external_supporting:1,document_record:2,external_linked:3,external_pending:4,external_other:5,external_unreadable:6};
const readLabels={read:'مقروء بالكامل',partial:'قراءة جزئية — تحتاج تحققًا',unreadable:'غير مقروء'};
const bucket='sd-external-evidence';
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
function checkScope(scope,isCurrentScope){
 if(!uuid.test(scope?.schoolId||'')||!uuid.test(scope?.elementId||'')||typeof isCurrentScope!=='function'||!isCurrentScope(scope))
  throw Error('school or criterion scope is no longer valid');
}
async function rows(db,table,columns,filter,order='id'){
 const out=[];
 for(let n=0;n<10000;n+=500){
  const r=await filter(db.from(table).select(columns)).order(order,{ascending:true}).range(n,n+499);
  if(r?.error||!Array.isArray(r?.data))throw Error('scoped read failed');
  out.push(...r.data);if(r.data.length<500)return out;
 }throw Error('read limit; narrow scope');
}
export async function readPlanReview({db,scope,isCurrentScope,enabled=false}={}){
 if(enabled!==true||typeof db?.rpc!=='function'||typeof db?.from!=='function')throw Error('review disabled');
 checkScope(scope,isCurrentScope);const s=Object.freeze({...scope}),{schoolId,elementId}=s;
 const es=await rows(db,'sd_elements','id,school_id,title,details,is_active',q=>q.eq('school_id',schoolId).eq('id',elementId).eq('is_active',true));
 if(es.length!==1||es[0].id!==elementId||es[0].school_id!==schoolId||es[0].is_active!==true||!goodTitle(es[0].title)||typeof es[0].details!=='string'||!es[0].details.trim())throw Error('official criterion missing');
 const element=Object.freeze({...es[0]});checkScope(s,isCurrentScope);
 // Both RPCs validate document and plan authorization on the server.
 const legacy=await readLegacyProgramCandidates({db,scope:s,isCurrentScope,enabled:true});
 checkScope(s,isCurrentScope);
 const [docs,folders,files]=await Promise.all([
  rows(db,'sd_evidence','id,school_id,element_id,title,is_published,external_content_sha256',q=>q.eq('school_id',schoolId).eq('element_id',elementId)),
  rows(db,'sd_external_folders','id,school_id,name,kind,last_sync_at',q=>q.eq('school_id',schoolId).eq('archived',false)),
  rows(db,'sd_external_files','id,school_id,folder_id,file_name,content_sha256,index_state,present,indexed_at',q=>q.eq('school_id',schoolId).eq('present',true))
 ]);
 checkScope(s,isCurrentScope);
 if(docs.some(x=>x.school_id!==schoolId||x.element_id!==elementId||!uuid.test(x.id)||!goodTitle(x.title))||
    folders.some(x=>x.school_id!==schoolId||!uuid.test(x.id)||!goodTitle(x.name)||!['drive','local'].includes(x.kind))||
    files.some(x=>x.school_id!==schoolId||!uuid.test(x.id)||!uuid.test(x.folder_id)||x.present!==true||!sha.test(x.content_sha256)||!goodTitle(x.file_name)||!['read','partial','unreadable'].includes(x.index_state)))
  throw Error('unexpected record scope or format');
 const fs=new Set(folders.map(f=>f.id)), existingHash=new Set(docs.map(x=>x.external_content_sha256).filter(Boolean));
 const all=uniqueByHash(files.filter(f=>fs.has(f.folder_id)));
 const eligible=all.filter(f=>f.index_state!=='unreadable'&&!existingHash.has(f.content_sha256));
 const fingerprint=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(element.title+'\n'+element.details)));
 // Only existing assessments, using the same verified revision contract as V71.
 const assessments=eligible.length?await rows(db,'sd_external_assessments','school_id,element_id,file_id,content_sha256,result,criterion_hash,engine_version',
  q=>q.eq('school_id',schoolId).eq('element_id',elementId).eq('criterion_hash',fingerprint).eq('engine_version',MATCH_ENGINE),'file_id'):[];
 if(assessments.some(x=>x.school_id!==schoolId||x.element_id!==elementId||x.criterion_hash!==fingerprint||x.engine_version!==MATCH_ENGINE))
  throw Error('unexpected assessment scope');
 checkScope(s,isCurrentScope);
 // A refreshed criterion must match the version used during read; never mix references.
 const fresh=await rows(db,'sd_elements','id,school_id,title,details,is_active',q=>q.eq('school_id',schoolId).eq('id',elementId).eq('is_active',true));
 if(fresh.length!==1||fresh[0].id!==elementId||fresh[0].school_id!==schoolId||fresh[0].is_active!==true||fresh[0].title!==element.title||fresh[0].details!==element.details)
  throw Error('criterion changed; refresh review');
 checkScope(s,isCurrentScope);
 const valid=validExternalResults(eligible,assessments);
 const folderById=new Map(folders.map(f=>[f.id,f]));
 // Preserve the exact saved engine classification; never infer a program match from a title.
 const ranked=all.map(f=>{
  const r=valid.get(f.id),folder=folderById.get(f.folder_id);
  const kind=existingHash.has(f.content_sha256)?'external_linked':f.index_state==='unreadable'?'external_unreadable':
   !r?'external_pending':r.recommended===true?'external_candidate':r.supporting===true?'external_supporting':'external_other';
  return {item:{id:f.id,title:f.file_name,kind,indexState:f.index_state,folderId:f.folder_id,folderName:folder.name,source:folder.kind,
   contentHash:f.content_sha256,indexedAt:f.indexed_at,reason:boundedText(r?.reason),
   locations:Array.isArray(r?.locations)?r.locations.slice(0,12).map(x=>boundedText(x,100)).filter(Boolean):[]},
   rank:Number.isFinite(r?.score)?r.score:-1};
 });
 ranked.sort((a,b)=>kindOrder[a.item.kind]-kindOrder[b.item.kind]||b.rank-a.rank||a.item.title.localeCompare(b.item.title,'ar'));
 const external=ranked.map(x=>x.item);
 return {schoolId,elementId,title:element.title,details:element.details,reference:legacy.reference,programs:legacy.candidates,
  existingDocuments:docs.map(d=>({id:d.id,title:d.title,kind:'document_record'})),external,
  coverage:{folders:folders.length,incompleteFolders:folders.filter(f=>!f.last_sync_at).length,files:all.length,
    full:all.filter(f=>f.index_state==='read').length,partial:all.filter(f=>f.index_state==='partial').length,unreadable:all.filter(f=>f.index_state==='unreadable').length,
    eligible:eligible.length,analyzed:valid.size,remaining:Math.max(0,eligible.length-valid.size),coverageVerified:false},
  unresolvedLegacyLinks:legacy.unresolvedLegacyLinks,reviewRequired:true,autoApprove:false,countsAsEvidence:false};
}
const states={review_candidate:'علاقة سابقة — مرشح للمراجعة',existing_approved_relation:'ارتباط البرنامج معتمد مسبقًا',existing_review_candidate:'مرشح محفوظ للمراجعة',previously_rejected:'مرفوض سابقًا — يحتاج قرارًا جديدًا'};
const kinds={document_record:'شاهد مسجل — يحتاج مراجعة محتواه',external_candidate:'مرشح محتوى للمراجعة',external_supporting:'شاهد مساند يحتاج استكمالًا',external_linked:'مرتبط مسبقًا بالمؤشر',external_pending:'بانتظار التحليل',external_other:'محلل — غير مرشح آليًا',external_unreadable:'تعذر القراءة'};
const sourceLabel=x=>x.kind==='document_record'?'سجل شواهد المؤشر':(x.source==='drive'?'Google Drive':'مجلد محلي')+' · '+x.folderName;
const normalize=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/[ً-ٰٟـ]/g,'').replace(/[أإآ]/g,'ا').trim();
function el(doc,tag,parent,text){const n=doc.createElement(tag);if(text!=null)n.textContent=text;if(parent)parent.append(n);return n;}
function btn(doc,parent,label,fn){const b=el(doc,'button',parent,label);b.type='button';b.onclick=fn;b.className='secondary';return b;}
// Fetch a short-lived link only after explicit user action. Verify current authorization,
// folder membership, storage prefix and the indexed revision again; never return a public URL.
export async function readPrivatePreview({db,scope,isCurrentScope,item,enabled=false}={}){
 if(enabled!==true||!item||!uuid.test(item.id||'')||!uuid.test(item.folderId||'')||!sha.test(item.contentHash||''))throw Error('invalid preview');
 checkScope(scope,isCurrentScope);
 await readLegacyProgramCandidates({db,scope,isCurrentScope,enabled:true});
 checkScope(scope,isCurrentScope);
 const [f,folders]=await Promise.all([
  rows(db,'sd_external_files','id,school_id,folder_id,content_sha256,indexed_at,present,object_path',q=>q.eq('school_id',scope.schoolId).eq('id',item.id).eq('folder_id',item.folderId).eq('present',true)),
  rows(db,'sd_external_folders','id,school_id,archived',q=>q.eq('school_id',scope.schoolId).eq('id',item.folderId).eq('archived',false))
 ]);
 checkScope(scope,isCurrentScope);
 if(f.length!==1||folders.length!==1||folders[0].id!==item.folderId||folders[0].school_id!==scope.schoolId||folders[0].archived!==false||
  f[0].id!==item.id||f[0].school_id!==scope.schoolId||f[0].folder_id!==item.folderId||f[0].present!==true||f[0].content_sha256!==item.contentHash||f[0].indexed_at!==item.indexedAt)throw Error('file changed');
 const path=f[0].object_path,prefix=scope.schoolId+'/'+item.folderId+'/';
 if(typeof path!=='string'||!path.startsWith(prefix)||path.length<=prefix.length||path.split('/').some(x=>!x||x==='.'||x==='..')||/[\\%?#\u0000-\u001f]/.test(path))throw Error('invalid storage path');
 const r=await db.storage.from(bucket).createSignedUrl(path,300);checkScope(scope,isCurrentScope);
 if(r?.error||typeof r?.data?.signedUrl!=='string')throw Error('preview unavailable');
 const u=new URL(r.data.signedUrl),origin=new URL(db.supabaseUrl);
 if(u.protocol!=='https:'||u.origin!==origin.origin||u.username||u.password||decodeURIComponent(u.pathname)!=='/storage/v1/object/sign/'+bucket+'/'+path||!u.searchParams.get('token'))throw Error('invalid preview URL');
 return u.href;
}
// Only selection and filtering state. No approval or change to the plan.
export function renderPlanReview(doc,parent,data,{preview}={}){
 parent.replaceChildren();
 el(doc,'p',parent,'المؤشر '+data.reference+' — '+data.title);
 const details=el(doc,'details',parent);details.open=false;el(doc,'summary',details,'تفاصيل المؤشر وأمثلة الإثبات');el(doc,'p',details,data.details);
 const programs=el(doc,'section',parent);programs.className='bridge-missing-row';el(doc,'h3',programs,'البرامج المرتبطة سابقًا');
 let programSelect=null,selected=null;
 const programStatus=el(doc,'p',programs);
 if(data.programs.length){
  const label=el(doc,'label',programs,'حدد البرنامج للمراجعة');programSelect=el(doc,'select',label);programSelect.setAttribute('aria-label','البرنامج');
  const blank=el(doc,'option',programSelect,'اختر برنامجًا');blank.value='';
  for(const p of data.programs){const op=el(doc,'option',programSelect,p.title);op.value=p.programId;op.disabled=p.state==='previously_rejected';}
 }else programStatus.textContent='لا توجد علاقة برنامج قابلة للتحقق من الروابط السابقة. لا يعني ذلك عدم وجود برنامج مناسب.';
 if(data.unresolvedLegacyLinks)el(doc,'p',programs,data.unresolvedLegacyLinks+' رابط سابق يحتاج التحقق من مصدره.');
 const result=el(doc,'section',parent);result.className='bridge-missing-row v72-review-selection';el(doc,'h3',result,'خطوة المراجعة التالية');const status=el(doc,'p',result);status.setAttribute('role','status');
 const documents=el(doc,'section',parent);documents.className='bridge-missing-row v72-library';el(doc,'h3',documents,'مكتبة الشواهد والمستندات');
 const c=data.coverage;
 el(doc,'p',documents,'المجلدات: '+c.files+' ملفًا فريدًا · '+c.full+' مقروء بالكامل · '+c.partial+' قراءة جزئية · '+c.analyzed+' تحليلًا محفوظًا من '+c.eligible+' ملف متاح للتحليل.');
 if(c.incompleteFolders||c.remaining||c.partial||c.unreadable)el(doc,'p',documents,'البحث غير مكتمل: توجد ملفات أو تحليلات أو قراءات تحتاج استكمالًا. لا يمكن إثبات غياب الشاهد.');
 el(doc,'p',documents,'ترتيب نتائج التحليل المحفوظة حسب المؤشر، وليس تقييمًا للبرنامج. الملفات الأخرى متاحة للمراجعة اليدوية.');
 const choices=[...data.existingDocuments,...data.external].sort((a,b)=>kindOrder[a.kind]-kindOrder[b.kind]);
 const toolbar=el(doc,'div',documents);toolbar.className='v72-library-tools';
 const searchLabel=el(doc,'label',toolbar,'البحث باسم الملف أو المصدر');const search=el(doc,'input',searchLabel);search.type='search';search.setAttribute('aria-label','البحث في مكتبة الشواهد');search.placeholder='بحث في المكتبة';
 const filterLabel=el(doc,'label',toolbar,'حالة الشاهد');const filter=el(doc,'select',filterLabel);filter.setAttribute('aria-label','حالة الشاهد');
 const allOption=el(doc,'option',filter,'جميع الحالات ('+choices.length+')');allOption.value='all';filter.value='all';
 for(const key of Object.keys(kindOrder)){const n=choices.filter(x=>x.kind===key).length;const op=el(doc,'option',filter,kinds[key]+' ('+n+')');op.value=key;}
 const folderLabel=el(doc,'label',toolbar,'المصدر');const folderFilter=el(doc,'select',folderLabel);folderFilter.setAttribute('aria-label','مصدر الشاهد');
 const sources=new Map([['all','جميع المصادر'],['registered','سجل شواهد المؤشر']]);
 for(const x of data.external)sources.set(x.folderId,sourceLabel(x));
 for(const [k,v] of sources){const op=el(doc,'option',folderFilter,v);op.value=k;}folderFilter.value='all';
 const count=el(doc,'p',documents);count.setAttribute('role','status');
 const list=el(doc,'div',documents);list.className='v72-library-list';let limit=20,chooseButtons=[];
 const more=btn(doc,documents,'عرض المزيد',()=>{limit+=20;draw();});
 function update(){
  const p=data.programs.find(x=>x.programId===programSelect?.value),x=selected;
  if(p)programStatus.textContent=states[p.state]+' · '+p.verifiedLegacySources+' مصدر مرتبط سابقًا.';else if(data.programs.length)programStatus.textContent='الارتباط السابق لا يعني اعتماد برنامج أو شاهد.';
  status.textContent=p&&x?'المحدد للمراجعة: '+p.title+' / '+x.title+' — '+kinds[x.kind]+(x.indexState==='partial'?' · القراءة جزئية':'')+'. لم يتم حفظ اختيار أو اعتماد. تحقق من المحتوى والفترة والمدرسة وعلاقته بالبرنامج قبل الربط.':'اختر برنامجًا وشاهدًا لمراجعة العلاقة. لا يغيّر هذا العرض حالة البرنامج أو تقويم الخطة.';
 }
 function draw(){
  list.replaceChildren();chooseButtons=[];
  const q=normalize(search.value),matches=choices.filter(x=>(filter.value==='all'||x.kind===filter.value)&&(folderFilter.value==='all'||(folderFilter.value==='registered'?x.kind==='document_record':x.folderId===folderFilter.value))&&(!q||normalize(x.title+' '+sourceLabel(x)).includes(q)));
  count.textContent='عرض '+Math.min(limit,matches.length)+' من '+matches.length+' نتيجة';more.hidden=matches.length<=limit;
  if(!matches.length)el(doc,'p',list,'لا توجد ملفات تطابق البحث أو التصنيف المحدد.');
  for(const x of matches.slice(0,limit)){
   const card=el(doc,'article',list);card.className='bridge-sourcecard v72-library-card';card.setAttribute('data-kind',x.kind);
   el(doc,'strong',card,x.title);el(doc,'p',card,sourceLabel(x)+(x.indexState?' · '+readLabels[x.indexState]:''));
   const state=el(doc,'p',card,kinds[x.kind]);state.className='v72-library-state';
   if(x.reason)el(doc,'p',card,'سبب التصنيف المحفوظ: '+x.reason);
   if(x.locations?.length)el(doc,'p',card,'مواضع الصلة: '+x.locations.join('، '));
   const actions=el(doc,'div',card);actions.className='v72-library-actions';
   const choose=btn(doc,actions,selected===x?'محدد للمراجعة':'اختيار للمراجعة',()=>{selected=x;update();for(const [item,b] of chooseButtons){b.textContent=item===selected?'محدد للمراجعة':'اختيار للمراجعة';b.setAttribute('aria-pressed',String(item===selected));}});choose.setAttribute('aria-pressed',String(selected===x));chooseButtons.push([x,choose]);
   if(x.kind!=='document_record'&&typeof preview==='function'){
    const notice=el(doc,'p',card);notice.setAttribute('role','status');
    const open=btn(doc,actions,'معاينة الملف الخاص',async()=>{open.disabled=true;notice.replaceChildren();notice.textContent='جارٍ التحقق من الملف…';
     try{const url=await preview(x);notice.textContent='';const a=el(doc,'a',notice,'فتح الملف الأصلي (رابط مؤقت، 5 دقائق)');a.href=url;a.target='_blank';a.rel='noopener noreferrer';}
     catch{notice.textContent='تعذر فتح الملف أو تغيرت صلاحيته. حدّث المعاينة وأعد المحاولة.';}finally{open.disabled=false;}
    });
   }else if(x.kind==='document_record')el(doc,'p',card,'لفتح هذا الشاهد، ارجع إلى مرفقات المؤشر.');
  }
 }
 function reset(){limit=20;draw();}
 search.oninput=reset;filter.onchange=reset;folderFilter.onchange=reset;
 if(programSelect)programSelect.onchange=update;update();draw();
 return {programSelect,search,filter,folderFilter,list,status};
}
export function openPlanReview({doc=document,db,scope,isCurrentScope,enabled=false}={}){
 checkScope(scope,isCurrentScope);if(enabled!==true)throw Error('review disabled');
 const d=el(doc,'dialog',doc.body);d.className='bridge-picker';d.setAttribute('aria-label','معاينة ربط الشاهد بالبرنامج');
 const head=el(doc,'div',d);head.className='bridge-dialoghead';el(doc,'h2',head,'معاينة ربط الشاهد بالبرنامج — قراءة فقط');btn(doc,head,'إغلاق',()=>d.close());
 const body=el(doc,'div',d);body.className='bridge-dialogbody';const note=el(doc,'p',body,'قراءة النتائج المحفوظة فقط؛ لا يبدأ هذا المسار الاستيراد أو التحليل أو الاعتماد.');
 const refresh=btn(doc,body,'تحديث المعاينة',()=>void load());const content=el(doc,'div',body);
 let sequence=0;
 async function load(){
  const n=++sequence;refresh.disabled=true;content.replaceChildren();note.textContent='جارٍ قراءة البيانات المصرح بها…';
  try{const result=await readPlanReview({db,scope,isCurrentScope,enabled:true});if(!d.open||n!==sequence||!isCurrentScope(scope))return;
   renderPlanReview(doc,content,result,{preview:item=>readPrivatePreview({db,scope,isCurrentScope:x=>d.open&&n===sequence&&isCurrentScope(x),item,enabled:true})});note.textContent='معاينة للقراءة فقط · لا يوجد حفظ أو اعتماد.';
  }catch{if(d.open&&n===sequence){content.replaceChildren();note.textContent='تعذر التحقق من البيانات أو الصلاحية. أعد المحاولة من المؤشر نفسه.';}}finally{if(d.open&&n===sequence)refresh.disabled=false;}
 }
 const timer=setInterval(()=>{if(!isCurrentScope(scope)&&d.open){content.replaceChildren();d.close();}},1000);
 d.addEventListener('close',()=>{sequence++;clearInterval(timer);content.replaceChildren();d.remove();},{once:true});
 d.showModal();void load();return d;
}
