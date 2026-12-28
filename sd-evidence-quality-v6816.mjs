import {riyadhDate,summarizeUnprovidedPrograms,summarizeQuality} from './sd-evidence-progress-v6816.mjs';
// Isolated preview: no writes, no automatic publishing and no model requests without explicit action.
const label={linked_manual:'مرفق أو رابط مضاف',catalog:'دليل المعايير',plan:'الخطة التشغيلية',tamkeen_link:'شاهد تمكين مرتبط',tamkeen:'تمكين — مرشح',live:'تمكين — تقرير حي'};
const kinds=['linked_manual','catalog','plan','tamkeen_link','tamkeen','live'];
const list=v=>Array.isArray(v)?v:[];
const url=v=>{try{const u=new URL(v);return u.protocol==='https:'?u.href:null}catch{return null}};
export function collectQualitySources({manual=[],catalog=[],plan={},tamkeen={},live=[]},elementId){
  const rows=[],seen=new Set();
  const identityFor=(kind,key,details)=>details.identity||(details.bucket&&details.path?'file:'+details.bucket+'/'+details.path:url(details.url)?'url:'+url(details.url):kind+':'+key);
  const folderUrl=v=>{try{return /\/folders\//.test(new URL(v).pathname)}catch{return false}};
  function add(kind,key,title,status,details={}){
    if(typeof key!=='string'||!key)return;
    const id=kind+':'+key;if(seen.has(id))return;seen.add(id);
    const folder=!!details.folder||folderUrl(details.url);
    rows.push({kind,key,id,title:String(title||label[kind]),status,...details,folder,identity:identityFor(kind,key,details),isPotentialEvidence:details.isPotentialEvidence===true&&!folder});
  }
  for(const v of manual)add('linked_manual',v.id,v.title,'مرتبط',{url:v.url,bucket:'sd-documents',path:v.file_path,size:v.file_size,isPotentialEvidence:!!v.file_path||!!url(v.url),revision:v.updated_at||v.created_at||null});
  for(const v of catalog)add('catalog',v.id,'رابط الدليل '+(v.source_order??'')+' — '+({document:'وثيقة',folder:'مجلد',form:'نموذج',service:'خدمة'}[v.source_kind]||'مصدر'),'مرشح',{url:v.source_url,folder:v.source_kind==='folder',isPotentialEvidence:false,revision:v.captured_at||null});
  const linkedPlan=new Set(list(plan.links).filter(x=>x.element_id===elementId).map(x=>x.source_key));
  if(plan.allowed===true)for(const v of list(plan.sources))add('plan',v.source_key,v.title,linkedPlan.has(v.source_key)?'مرتبط':'مرشح',{url:v.url,bucket:v.bucket,path:v.path,isPotentialEvidence:['program_file','program_url','appendix_file','appendix_record'].includes(v.kind),revision:v.updated_at||null});
  const linkRows=list(tamkeen.links).filter(x=>x.element_id===elementId);
  if(tamkeen.can_approve===true){
    for(const v of linkRows)add('tamkeen_link',v.id,v.title||v.evidence_title,({approved:'معتمد للربط',pending:'بانتظار المراجعة',revision_required:'يحتاج استكمالًا',rejected:'مرفوض'})[v.status]||'مرتبط',{identity:'tamkeen:'+String(v.source_type||'')+':'+String(v.source_id||v.id),isPotentialEvidence:true,revision:v.reviewed_at||v.created_at||null});
    for(const v of list(tamkeen.sources))add('tamkeen',v.source_id,v.title,'مرشح',{identity:'tamkeen:'+String(v.source_type||'')+':'+v.source_id,isPotentialEvidence:true,revision:v.updated_at||null});
    for(const v of list(live)){const s=v.source||{};add('live',s.source_id||v.source_id,s.title||v.title,'مرشح حي',{identity:'tamkeen:'+String(s.source_type||v.source_type||'')+':'+(s.source_id||v.source_id),isPotentialEvidence:true,revision:s.updated_at||null});}
  }
  return rows.sort((a,b)=>Number(a.status.includes('مرشح'))-Number(b.status.includes('مرشح'))||a.title.localeCompare(b.title,'ar'));
}
export async function openQualityPreview({db,e,schoolId,standard,isActive}){
  if(!isActive())return;
  const n=(tag,t,parent)=>{const x=document.createElement(tag);if(t!=null)x.textContent=t;if(parent)parent.append(x);return x};
  const d=n('dialog',null,document.body);d.className='bridge-picker';d.setAttribute('aria-label','تقويم جودة الشواهد');
  const head=n('div',null,d);head.className='bridge-dialoghead';n('h2','تقويم جودة الشواهد — نسخة اختبار',head);
  const close=n('button','العودة إلى المصادر',head);close.type='button';close.onclick=()=>d.close();
  const body=n('div',null,d);body.className='bridge-dialogbody';
  n('strong',standard?.title||'المعيار',body);n('p',e.title,body);n('p',e.details||'تفاصيل المؤشر غير مسجلة، لا تصدر درجة.',body);
  const status=n('p','جارٍ حصر المصادر المصرح بها…',body);status.setAttribute('role','status');
  const qualityStatus=n('p','لا توجد درجة قبل تقويم محتوى شاهد متوفر.',body);qualityStatus.className='bridge-meta';qualityStatus.setAttribute('aria-live','polite');
  const scheduleStatus=n('p','جودة الشواهد لا تتأثر بما لم يتوفر من الخطة بعد.',body);scheduleStatus.className='bridge-meta';
  const refresh=n('button','تحديث الشواهد المتوفرة',body);refresh.type='button';refresh.className='secondary';refresh.disabled=true;
  const search=n('input',null,body);search.placeholder='بحث عن شاهد';search.setAttribute('aria-label','بحث عن شاهد');
  const sourceFilter=n('select',null,body);n('option','جميع المصادر',sourceFilter).value='';
  for(const k of kinds)n('option',label[k],sourceFilter).value=k;
  const select=n('select',null,body);select.setAttribute('aria-label','اختيار الشاهد');select.disabled=true;
  const info=n('p','',body);info.className='bridge-meta';
  const sourceLink=n('a','فتح رابط الشاهد الأصلي',body);sourceLink.hidden=true;sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';sourceLink.referrerPolicy='no-referrer';
  const importButton=n('button','قراءة المرفق النصي المصرح به',body);importButton.type='button';importButton.className='secondary';importButton.hidden=true;
  const contentLabel=n('label','مقتطف من المحتوى الفعلي للشاهد (بعد إزالة البيانات الشخصية بالكامل)',body);
  const input=n('textarea',null,contentLabel);input.rows=7;input.maxLength=12000;input.placeholder='أدخل نصًا من الملف أو التقرير الفعلي؛ لا تكتفِ بعنوان الشاهد.';
  n('p','لا تُرفع الملفات تلقائيًا إلى خدمة الذكاء. تُرسل فقط الفقرة التي راجعتها عند طلب التحليل. لا يُستخدم تقييم الخطة التشغيلية إطلاقًا في أي محور. لا تمنح هذه النسخة درجة من رابط أو مجلد لم يُقرأ، ولا تعتبر المقتطف تحققًا من كامل الملف.',body).className='bridge-meta';
  const consent=n('label',null,body);const cb=n('input',null,consent);cb.type='checkbox';consent.append(document.createTextNode(' أؤكد خلو المقتطف من الأسماء والبيانات الشخصية والمعلومات الخاصة، وأوافق على تحليله.'));
  const run=n('button','تقويم المقتطف وفق المحاور الخمسة',body);run.type='button';run.className='bridge-primary';run.disabled=true;
  const result=n('section',null,body);result.setAttribute('aria-live','polite');
  let rows=[],current=null,busy=false;
  const assessed=new Map();
  function updateQuality(){const v=summarizeQuality(rows,assessed);qualityStatus.textContent=(v.qualityAverage===null?'متوسط جودة المقتطفات: لم يُحسب بعد':('متوسط تقويم المقتطفات في الجلسة: '+v.qualityAverage+'/100'))+' · المقوّم: '+v.reviewed+' · لديه سجل شاهد بانتظار فحص المحتوى: '+v.waitingForContent+' · مصادر مرشحة تحتاج تحققًا: '+v.unverifiedCandidates+'. لا تدخل الشواهد غير المقوّمة أو المستقبلية في المتوسط.';}
  const stillActive=()=>d.open&&d.isConnected&&isActive();
  const textFile=x=>x?.path&&/\.(txt|csv|md)$/i.test(x.path)&&['sd-documents','plan-evidence-v49','plan-appendices-v64','plan-evidence'].includes(x.bucket)&&(x.size==null||Number(x.size)<=100000);
  function sync(){const allowed=!!current&&!current.folder&&!!String(e.details||'').trim()&&input.value.trim().length>=40&&cb.checked&&stillActive();run.disabled=busy||!allowed;select.disabled=busy||!rows.length;search.disabled=sourceFilter.disabled=input.disabled=cb.disabled=busy;importButton.disabled=busy;close.disabled=busy;refresh.disabled=busy;}
  function updateSource(){current=rows.find(x=>x.id===select.value)||null;input.value='';cb.checked=false;result.replaceChildren();info.textContent=current?label[current.kind]+' · '+current.status+(current.folder?' · يجب فحص كل ملف على حدة؛ لا تُقيّم حاوية المجلد.':' · لم يتم التحقق من المحتوى الكامل.'):'';const target=url(current?.url);sourceLink.hidden=!target;if(target)sourceLink.href=target;else sourceLink.removeAttribute('href');importButton.hidden=!textFile(current);sync();}
  function redraw(){const previous=select.value;select.replaceChildren();n('option','اختر الشاهد',select).value='';const q=search.value.trim().toLowerCase();const visible=rows.filter(x=>(!sourceFilter.value||x.kind===sourceFilter.value)&&(!q||x.title.toLowerCase().includes(q)));for(const x of visible)n('option',label[x.kind]+' — '+x.title+' ('+x.status+')',select).value=x.id;if(visible.some(x=>x.id===previous)){select.value=previous;current=rows.find(x=>x.id===previous)||null;}else updateSource();sync();}
  search.oninput=sourceFilter.onchange=redraw;select.onchange=updateSource;input.oninput=()=>{cb.checked=false;result.replaceChildren();sync()};cb.onchange=sync;
  importButton.onclick=async()=>{const row=current;if(!stillActive()||busy||!textFile(row))return;busy=true;sync();try{
    const r=await db.storage.from(row.bucket).download(row.path);if(r.error||!r.data)throw Error();if(r.data.size>100000)throw Error();const v=await r.data.text();if(!stillActive()||row!==current)return;input.value=v.slice(0,12000);cb.checked=false;result.replaceChildren();n('p',v.length>12000?'قُرئ جزء من الملف فقط؛ احذف البيانات الخاصة قبل طلب التحليل.':'قُرئ المرفق النصي؛ احذف البيانات الخاصة قبل طلب التحليل.',result);
  }catch{if(stillActive())n('p','تعذرت قراءة الملف المصرح به أو تجاوز الحد؛ لم تتم دراسته.',result)}finally{busy=false;sync()}};
  run.onclick=async()=>{const row=current;if(run.disabled||!stillActive()||!row)return;busy=true;sync();result.replaceChildren();n('p','جارٍ التقويم وفق المرجع…',result);try{
    const r=await db.functions.invoke('sd-evidence-quality-v6816',{body:{school_id:schoolId,element_id:e.id,source_kind:row.kind,source_key:row.key,excerpt:input.value,confirm_redacted_excerpt:true}});
    if(!stillActive()||current!==row)return;result.replaceChildren();
    const v=r.data;if(r.error||!v?.success||v.school_id!==schoolId||v.element_id!==e.id||v.source_kind!==row.kind||v.source_key!==row.key)throw Error();
    if(v.score===null){n('p',v.status==='independent_content_missing'?'لا توجد درجة: لم يتوفر دليل مستقل عن تقييم الخطة أو المحتوى غير كافٍ.':'لا توجد درجة: المحتوى أو المرجع غير كافٍ.',result);return}
    if(v.status!=='content_excerpt_reviewed'||v.analysis_basis!=='reviewer_supplied_excerpt'||v.official_score!==false||v.evidence_basis!=='independent_evidence'||!Number.isInteger(v.score)||v.score<0||v.score>100||!Array.isArray(v.dimensions))throw Error();
    assessed.set(row.id,{score:v.score,status:v.status,analysis_basis:v.analysis_basis,evidence_basis:v.evidence_basis,official_score:v.official_score,reviewedAt:Date.now(),revision:row.revision??null});updateQuality();
    n('h3',v.score+' / 100 — تقويم أولي للمقتطف',result);n('p','ليس تقييمًا رسميًا ولا إثباتًا لاكتمال الملف أو اعتمادًا للشاهد.',result);
    for(const x of v.dimensions){const card=n('article',null,result);card.className='bridge-linked-row';n('strong',x.title+' — '+x.points+'/'+x.max,card);n('p',x.reason,card);if(x.quote)n('p','قرينة نصية: '+x.quote,card)}
    n('p',v.summary,result);for(const x of list(v.missing))n('p','يلزم استكمال: '+x,result);
  }catch{if(stillActive()){result.replaceChildren();n('p','تعذر التحقق من نتيجة التقويم أو لم تُفعّل خدمة الاختبار. لم تُحفظ درجة.',result)}}finally{busy=false;sync()}};
  d.addEventListener('cancel',ev=>{if(busy)ev.preventDefault()});d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();sync();
  const args={p_sd_school_id:schoolId};
  async function loadSources(){
  if(busy||!stillActive())return;busy=true;sync();status.textContent='جارٍ تحديث حصر الشواهد المتوفرة…';
  try{const calls=[
    ['manual',()=>db.from('sd_evidence').select('id,title,url,file_path,file_size,created_at,updated_at').eq('school_id',schoolId).eq('element_id',e.id)],
    ['catalog',()=>db.from('sd_manual_sources_v6811').select('id,source_url,source_kind,source_order,captured_at').eq('school_id',schoolId).eq('element_id',e.id).order('source_order')],
    ['plan',()=>db.rpc('sd_plan_bridge_load_v65',args)],
    ['tamkeen',()=>db.rpc('sd_tamkeen_dashboard_v684',args)],
    ['live',()=>db.rpc('sd_tamkeen_element_matches_v685',{...args,p_element_id:e.id})],
    ['schedule',()=>db.rpc('sd_plan_schedule_v6816',args)]
  ];
  const settled=await Promise.allSettled(calls.map(([,fn])=>fn()));
  if(!stillActive())return;
  const data={},unavailable=[];
  settled.forEach((r,i)=>{const key=calls[i][0];if(r.status==='fulfilled'&&!r.value.error){data[key]=r.value.data??(key==='plan'||key==='tamkeen'?{}:[]);}else unavailable.push(key)});
  if(data.plan?.allowed!==true)unavailable.push('plan');
  if(data.tamkeen?.can_approve!==true)unavailable.push('tamkeen/live');
  const newRows=collectQualitySources(data,e.id);
  for(const [id,r] of assessed){const fresh=newRows.find(x=>x.id===id);if(!fresh||String(fresh.revision??'')!==String(r.revision??''))assessed.delete(id);}
  rows=newRows;updateQuality();input.value='';cb.checked=false;result.replaceChildren();
  if(data.plan?.allowed===true){const p=summarizeUnprovidedPrograms(data.plan.programs_without_evidence,data.schedule?.allowed===true?data.schedule.programs:[],riyadhDate());scheduleStatus.textContent='على مستوى خطة المدرسة — برامج لم يتوفر لها شاهد بعد: '+p.total+'؛ قبل موعد البداية: '+p.future+'، ضمن فترة التنفيذ: '+p.in_window+'، انتهت الفترة المجدولة: '+p.elapsed+'، توقيت غير متاح: '+p.unknown+'. لا تدخل أي منها في متوسط جودة الشواهد، وانتهاء الفترة ليس إثباتًا لعدم التنفيذ.';}else scheduleStatus.textContent='لم يُتح حصر مواعيد الخطة لهذا الحساب؛ لا يؤثر ذلك في درجة جودة الشواهد.';
  const counts=kinds.map(k=>label[k]+': '+rows.filter(r=>r.kind===k).length).join(' · ');
  status.textContent='تم حصر '+rows.length+' سجلًا من المصادر المتاحة. '+counts+(unavailable.length?' · بعض المصادر غير متاحة أو لا تسمح صلاحيات الحساب باستعراضها.':'')+' · لا يعني الحصر فحص المحتوى.';
  redraw();updateSource();
  }catch{if(stillActive())status.textContent='تعذر تحديث المصادر؛ لم تُعتبر الشواهد الناقصة صفرًا.';}finally{busy=false;if(stillActive())sync();}
  }
  refresh.onclick=()=>void loadSources();await loadSources();
}
