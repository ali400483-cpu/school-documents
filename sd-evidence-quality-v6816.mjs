// Isolated preview: no writes, no automatic publishing and no model requests without explicit action.
const label={linked_manual:'مرفق أو رابط مضاف',catalog:'دليل المعايير',plan:'الخطة التشغيلية',tamkeen_link:'شاهد تمكين مرتبط',tamkeen:'تمكين — مرشح',live:'تمكين — تقرير حي'};
const kinds=['linked_manual','catalog','plan','tamkeen_link','tamkeen','live'];
const list=v=>Array.isArray(v)?v:[];
const url=v=>{try{const u=new URL(v);return u.protocol==='https:'?u.href:null}catch{return null}};
export function collectQualitySources({manual=[],catalog=[],plan={},tamkeen={},live=[]},elementId){
  const rows=[],seen=new Set();
  function add(kind,key,title,status,details={}){
    if(typeof key!=='string'||!key)return;
    const id=kind+':'+key;if(seen.has(id))return;seen.add(id);
    rows.push({kind,key,id,title:String(title||label[kind]),status,...details});
  }
  for(const v of manual)add('linked_manual',v.id,v.title,'مرتبط',{url:v.url,bucket:'sd-documents',path:v.file_path,size:v.file_size});
  for(const v of catalog)add('catalog',v.id,'رابط الدليل '+(v.source_order??'')+' — '+({document:'وثيقة',folder:'مجلد',form:'نموذج',service:'خدمة'}[v.source_kind]||'مصدر'),'مرشح',{url:v.source_url,folder:v.source_kind==='folder'});
  const linkedPlan=new Set(list(plan.links).filter(x=>x.element_id===elementId).map(x=>x.source_key));
  if(plan.allowed===true)for(const v of list(plan.sources))add('plan',v.source_key,v.title,linkedPlan.has(v.source_key)?'مرتبط':'مرشح',{url:v.url,bucket:v.bucket,path:v.path});
  const linkRows=list(tamkeen.links).filter(x=>x.element_id===elementId);
  if(tamkeen.can_approve===true){
    for(const v of linkRows)add('tamkeen_link',v.id,v.title||v.evidence_title,({approved:'معتمد للربط',pending:'بانتظار المراجعة',revision_required:'يحتاج استكمالًا',rejected:'مرفوض'})[v.status]||'مرتبط');
    for(const v of list(tamkeen.sources))add('tamkeen',v.source_id,v.title,'مرشح');
    for(const v of list(live)){const s=v.source||{};add('live',s.source_id||v.source_id,s.title||v.title,'مرشح حي');}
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
  const search=n('input',null,body);search.placeholder='بحث عن شاهد';search.setAttribute('aria-label','بحث عن شاهد');
  const sourceFilter=n('select',null,body);n('option','جميع المصادر',sourceFilter).value='';
  for(const k of kinds)n('option',label[k],sourceFilter).value=k;
  const select=n('select',null,body);select.setAttribute('aria-label','اختيار الشاهد');select.disabled=true;
  const info=n('p','',body);info.className='bridge-meta';
  const sourceLink=n('a','فتح رابط الشاهد الأصلي',body);sourceLink.hidden=true;sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';sourceLink.referrerPolicy='no-referrer';
  const importButton=n('button','قراءة المرفق النصي المصرح به',body);importButton.type='button';importButton.className='secondary';importButton.hidden=true;
  const contentLabel=n('label','مقتطف من المحتوى الفعلي للشاهد (بعد إزالة البيانات الشخصية بالكامل)',body);
  const input=n('textarea',null,contentLabel);input.rows=7;input.maxLength=12000;input.placeholder='أدخل نصًا من الملف أو التقرير الفعلي؛ لا تكتفِ بعنوان الشاهد.';
  n('p','لا تُرفع الملفات تلقائيًا إلى خدمة الذكاء. تُرسل فقط الفقرة التي راجعتها عند طلب التحليل. لا تمنح هذه النسخة درجة من رابط أو مجلد لم يُقرأ، ولا تعتبر المقتطف تحققًا من كامل الملف.',body).className='bridge-meta';
  const consent=n('label',null,body);const cb=n('input',null,consent);cb.type='checkbox';consent.append(document.createTextNode(' أؤكد خلو المقتطف من الأسماء والبيانات الشخصية والمعلومات الخاصة، وأوافق على تحليله.'));
  const run=n('button','تقويم المقتطف وفق المحاور الخمسة',body);run.type='button';run.className='bridge-primary';run.disabled=true;
  const result=n('section',null,body);result.setAttribute('aria-live','polite');
  let rows=[],current=null,busy=false;
  const stillActive=()=>d.open&&d.isConnected&&isActive();
  const textFile=x=>x?.path&&/\.(txt|csv|md)$/i.test(x.path)&&['sd-documents','plan-evidence-v49','plan-appendices-v64','plan-evidence'].includes(x.bucket)&&(x.size==null||Number(x.size)<=100000);
  function sync(){const allowed=!!current&&!!String(e.details||'').trim()&&input.value.trim().length>=40&&cb.checked&&stillActive();run.disabled=busy||!allowed;select.disabled=busy||!rows.length;search.disabled=sourceFilter.disabled=input.disabled=cb.disabled=busy;importButton.disabled=busy;close.disabled=busy;}
  function updateSource(){current=rows.find(x=>x.id===select.value)||null;input.value='';cb.checked=false;result.replaceChildren();info.textContent=current?label[current.kind]+' · '+current.status+(current.folder?' · يجب فحص كل ملف في المجلد؛ الرابط ليس إثباتًا للممارسة.':' · لم يتم التحقق من المحتوى الكامل.'):'';const target=url(current?.url);sourceLink.hidden=!target;if(target)sourceLink.href=target;else sourceLink.removeAttribute('href');importButton.hidden=!textFile(current);sync();}
  function redraw(){const previous=select.value;select.replaceChildren();n('option','اختر الشاهد',select).value='';const q=search.value.trim().toLowerCase();const visible=rows.filter(x=>(!sourceFilter.value||x.kind===sourceFilter.value)&&(!q||x.title.toLowerCase().includes(q)));for(const x of visible)n('option',label[x.kind]+' — '+x.title+' ('+x.status+')',select).value=x.id;if(visible.some(x=>x.id===previous))select.value=previous;else updateSource();sync();}
  search.oninput=sourceFilter.onchange=redraw;select.onchange=updateSource;input.oninput=()=>{cb.checked=false;result.replaceChildren();sync()};cb.onchange=sync;
  importButton.onclick=async()=>{const row=current;if(!stillActive()||busy||!textFile(row))return;busy=true;sync();try{
    const r=await db.storage.from(row.bucket).download(row.path);if(r.error||!r.data)throw Error();if(r.data.size>100000)throw Error();const v=await r.data.text();if(!stillActive()||row!==current)return;input.value=v.slice(0,12000);cb.checked=false;result.replaceChildren();n('p',v.length>12000?'قُرئ جزء من الملف فقط؛ احذف البيانات الخاصة قبل طلب التحليل.':'قُرئ المرفق النصي؛ احذف البيانات الخاصة قبل طلب التحليل.',result);
  }catch{if(stillActive())n('p','تعذرت قراءة الملف المصرح به أو تجاوز الحد؛ لم تتم دراسته.',result)}finally{busy=false;sync()}};
  run.onclick=async()=>{const row=current;if(run.disabled||!stillActive()||!row)return;busy=true;sync();result.replaceChildren();n('p','جارٍ التقويم وفق المرجع…',result);try{
    const r=await db.functions.invoke('sd-evidence-quality-v6816',{body:{school_id:schoolId,element_id:e.id,source_kind:row.kind,source_key:row.key,excerpt:input.value,confirm_redacted_excerpt:true}});
    if(!stillActive()||current!==row)return;result.replaceChildren();
    const v=r.data;if(r.error||!v?.success||v.school_id!==schoolId||v.element_id!==e.id||v.source_kind!==row.kind||v.source_key!==row.key)throw Error();
    if(v.score===null){n('p','لا توجد درجة: المحتوى أو المرجع غير كافٍ.',result);return}
    if(v.status!=='content_excerpt_reviewed'||v.analysis_basis!=='reviewer_supplied_excerpt'||v.official_score!==false||!Number.isInteger(v.score)||v.score<0||v.score>100||!Array.isArray(v.dimensions))throw Error();
    n('h3',v.score+' / 100 — تقويم أولي للمقتطف',result);n('p','ليس تقييمًا رسميًا ولا إثباتًا لاكتمال الملف أو اعتمادًا للشاهد.',result);
    for(const x of v.dimensions){const card=n('article',null,result);card.className='bridge-linked-row';n('strong',x.title+' — '+x.points+'/'+x.max,card);n('p',x.reason,card);if(x.quote)n('p','قرينة نصية: '+x.quote,card)}
    n('p',v.summary,result);for(const x of list(v.missing))n('p','يلزم استكمال: '+x,result);
  }catch{if(stillActive()){result.replaceChildren();n('p','تعذر التحقق من نتيجة التقويم أو لم تُفعّل خدمة الاختبار. لم تُحفظ درجة.',result)}}finally{busy=false;sync()}};
  d.addEventListener('cancel',ev=>{if(busy)ev.preventDefault()});d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();sync();
  const args={p_sd_school_id:schoolId};
  const calls=[
    ['manual',()=>db.from('sd_evidence').select('id,title,url,file_path,file_size').eq('school_id',schoolId).eq('element_id',e.id)],
    ['catalog',()=>db.from('sd_manual_sources_v6811').select('id,source_url,source_kind,source_order').eq('school_id',schoolId).eq('element_id',e.id).order('source_order')],
    ['plan',()=>db.rpc('sd_plan_bridge_load_v65',args)],
    ['tamkeen',()=>db.rpc('sd_tamkeen_dashboard_v684',args)],
    ['live',()=>db.rpc('sd_tamkeen_element_matches_v685',{...args,p_element_id:e.id})]
  ];
  const settled=await Promise.allSettled(calls.map(([,fn])=>fn()));
  if(!stillActive())return;
  const data={},unavailable=[];
  settled.forEach((r,i)=>{const key=calls[i][0];if(r.status==='fulfilled'&&!r.value.error){data[key]=r.value.data??(key==='plan'||key==='tamkeen'?{}:[]);}else unavailable.push(key)});
  if(data.plan?.allowed!==true)unavailable.push('plan');
  if(data.tamkeen?.can_approve!==true)unavailable.push('tamkeen/live');
  rows=collectQualitySources(data,e.id);
  const counts=kinds.map(k=>label[k]+': '+rows.filter(r=>r.kind===k).length).join(' · ');
  status.textContent='تم حصر '+rows.length+' سجلًا من المصادر المتاحة. '+counts+(unavailable.length?' · بعض المصادر غير متاحة أو لا تسمح صلاحيات الحساب باستعراضها.':'')+' · لا يعني الحصر فحص المحتوى.';
  redraw();
}
