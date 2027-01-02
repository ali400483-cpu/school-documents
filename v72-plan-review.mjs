// V72 review-only panel over existing, authenticated V71 reads.
// No source import, assessment invocation, evidence/plan write or public sharing.
import {readLegacyProgramCandidates} from './docs/evidence-library/legacy-program-candidates.mjs';
import {uniqueByHash,validExternalResults,MATCH_ENGINE} from './external-evidence-v6816.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha=/^[0-9a-f]{64}$/;
const goodTitle=x=>typeof x==='string'&&x.trim()&&x.length<=1000;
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
  rows(db,'sd_external_folders','id,school_id,last_sync_at',q=>q.eq('school_id',schoolId).eq('archived',false)),
  rows(db,'sd_external_files','id,school_id,folder_id,file_name,content_sha256,index_state,present,indexed_at',q=>q.eq('school_id',schoolId).eq('present',true))
 ]);
 checkScope(s,isCurrentScope);
 if(docs.some(x=>x.school_id!==schoolId||x.element_id!==elementId||!uuid.test(x.id)||!goodTitle(x.title))||
    folders.some(x=>x.school_id!==schoolId||!uuid.test(x.id))||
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
 const external=eligible.flatMap(f=>{
  const r=valid.get(f.id);if(!r||r.recommended!==true&&r.supporting!==true)return [];
  return [{id:f.id,title:f.file_name,kind:r.recommended===true?'external_candidate':'external_supporting',indexState:f.index_state}];
 });
 return {schoolId,elementId,title:element.title,details:element.details,reference:legacy.reference,programs:legacy.candidates,
  existingDocuments:docs.map(d=>({id:d.id,title:d.title,kind:'document_record'})),external,
  coverage:{folders:folders.length,incompleteFolders:folders.filter(f=>!f.last_sync_at).length,files:all.length,
    full:all.filter(f=>f.index_state==='read').length,partial:all.filter(f=>f.index_state==='partial').length,unreadable:all.filter(f=>f.index_state==='unreadable').length,
    eligible:eligible.length,analyzed:valid.size,remaining:Math.max(0,eligible.length-valid.size),coverageVerified:false},
  unresolvedLegacyLinks:legacy.unresolvedLegacyLinks,reviewRequired:true,autoApprove:false,countsAsEvidence:false};
}
const states={review_candidate:'علاقة سابقة — مرشح للمراجعة',existing_approved_relation:'ارتباط البرنامج معتمد مسبقًا',existing_review_candidate:'مرشح محفوظ للمراجعة',previously_rejected:'مرفوض سابقًا — يحتاج قرارًا جديدًا'};
const kinds={document_record:'شاهد مسجل — يحتاج مراجعة محتواه',external_candidate:'مرشح محتوى للمراجعة',external_supporting:'شاهد مساند يحتاج استكمالًا'};
function el(doc,tag,parent,text){const n=doc.createElement(tag);if(text!=null)n.textContent=text;if(parent)parent.append(n);return n;}
function btn(doc,parent,label,fn){const b=el(doc,'button',parent,label);b.type='button';b.onclick=fn;b.className='secondary';return b;}
// This view has selection state only. No approve button or data write.
export function renderPlanReview(doc,parent,data){
 parent.replaceChildren();
 el(doc,'p',parent,'المؤشر '+data.reference+' — '+data.title);
 const details=el(doc,'details',parent);details.open=true;el(doc,'summary',details,'تفاصيل المؤشر وأمثلة الإثبات');el(doc,'p',details,data.details);
 const programs=el(doc,'section',parent);programs.className='bridge-missing-row';el(doc,'h3',programs,'البرامج المرتبطة سابقًا');
 let programSelect=null, sourceSelect=null;
 const programStatus=el(doc,'p',programs);
 if(data.programs.length){
  const label=el(doc,'label',programs,'حدد البرنامج للمراجعة');programSelect=el(doc,'select',label);programSelect.setAttribute('aria-label','البرنامج');
  const blank=el(doc,'option',programSelect,'اختر برنامجًا');blank.value='';
  for(const p of data.programs){const op=el(doc,'option',programSelect,p.title);op.value=p.programId;op.disabled=p.state==='previously_rejected';}
 }else programStatus.textContent='لا توجد علاقة برنامج قابلة للتحقق من الروابط السابقة. لا يعني ذلك عدم وجود برنامج مناسب.';
 if(data.unresolvedLegacyLinks)el(doc,'p',programs,data.unresolvedLegacyLinks+' رابط سابق يحتاج التحقق من مصدره.');
 const documents=el(doc,'section',parent);documents.className='bridge-missing-row';el(doc,'h3',documents,'الشواهد والمستندات للمراجعة');
 const c=data.coverage;
 el(doc,'p',documents,'المجلدات: '+c.files+' ملفًا فريدًا · '+c.full+' مقروء بالكامل · '+c.partial+' قراءة جزئية · '+c.analyzed+' تحليلًا محفوظًا من '+c.eligible+' ملف متاح للتحليل.');
 if(c.incompleteFolders||c.remaining||c.partial||c.unreadable)el(doc,'p',documents,'البحث غير مكتمل: توجد ملفات أو تحليلات أو قراءات تحتاج استكمالًا. لا يمكن إثبات غياب الشاهد.');
 const choices=[...data.existingDocuments,...data.external];
 if(choices.length){
  const lbl=el(doc,'label',documents,'حدد شاهدًا لمعاينة حالة المراجعة');sourceSelect=el(doc,'select',lbl);sourceSelect.setAttribute('aria-label','الشاهد');
  const op=el(doc,'option',sourceSelect,'اختر شاهدًا');op.value='';
  choices.forEach((x,i)=>{const o=el(doc,'option',sourceSelect,x.title+' — '+kinds[x.kind]);o.value=String(i);});
 } else el(doc,'p',documents,'لا توجد نتائج مراجعة جاهزة للعرض من المصادر الحالية.');
 const result=el(doc,'section',parent);result.className='bridge-missing-row';el(doc,'h3',result,'خطوة المراجعة التالية');const status=el(doc,'p',result);status.setAttribute('role','status');
 function update(){
  const p=data.programs.find(x=>x.programId===programSelect?.value),x=sourceSelect?.value!==''?choices[Number(sourceSelect?.value)]:null;
  if(p)programStatus.textContent=states[p.state]+' · '+p.verifiedLegacySources+' مصدر مرتبط سابقًا.';else if(data.programs.length)programStatus.textContent='الارتباط السابق لا يعني اعتماد برنامج أو شاهد.';
  status.textContent=p&&x?'المحدد للمراجعة: '+p.title+' / '+x.title+' — '+kinds[x.kind]+(x.indexState==='partial'?' · القراءة جزئية':'')+'. لم يتم حفظ اختيار أو اعتماد. افتح الشاهد الأصلي وتحقق من محتواه والفترة والمدرسة قبل الربط.':'اختر برنامجًا وشاهدًا لمراجعة العلاقة. لا يغيّر هذا العرض حالة البرنامج أو تقويم الخطة.';
 }
 if(programSelect)programSelect.onchange=update;if(sourceSelect)sourceSelect.onchange=update;update();
 return {programSelect,sourceSelect};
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
   renderPlanReview(doc,content,result);note.textContent='معاينة للقراءة فقط · لا يوجد حفظ أو اعتماد.';
  }catch{if(d.open&&n===sequence){content.replaceChildren();note.textContent='تعذر التحقق من البيانات أو الصلاحية. أعد المحاولة من المؤشر نفسه.';}}finally{if(d.open&&n===sequence)refresh.disabled=false;}
 }
 const timer=setInterval(()=>{if(!isCurrentScope(scope)&&d.open){content.replaceChildren();d.close();}},1000);
 d.addEventListener('close',()=>{sequence++;clearInterval(timer);content.replaceChildren();d.remove();},{once:true});
 d.showModal();void load();return d;
}
