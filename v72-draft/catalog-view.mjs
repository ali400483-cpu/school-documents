import {buildFeatureCatalog,makeMatchInput,validateMatchResult} from './features.mjs';
import {validatePeriod} from './catalog.mjs';
import {attachSupervision} from './supervision-source.mjs';
const states={available:'سجلات موثقة للمراجعة',needs_review:'تحتاج استكمالًا',empty:'لا سجلات مؤكدة في الفترة',protected:'التقرير الحالي المحمي',unlinked:'المصدر غير مربوط بعد',unavailable:'تعذر التحقق من المصدر'};
const bases={documented_field:'حقل موثق في سجل معتمد أو منشور',published_field:'حقل منشور في خطة منشورة',observed_indicator:'مؤشر تمت ملاحظته في زيارة معتمدة',completed_support_action:'إجراء دعم مكتمل في خطة معتمدة',observed_supervision_indicator:'بند ملاحظ في تقرير ميداني مكتمل ومرسل'};
function node(doc,tag,parent,text){
 const el=doc.createElement(tag);if(text!=null)el.textContent=text;if(parent)parent.append(el);return el;
}
function button(doc,parent,label,action){const b=node(doc,'button',parent,label);b.type='button';b.onclick=action;return b;}
function time(value){try{return new Intl.DateTimeFormat('ar-SA',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'}).format(new Date(value));}catch{return 'غير متاح';}}
export function openV72Catalog(doc,{db,schoolId,schoolName,element,from,to,canView,openProtectedEthics,requestAnalysis,requestSupervision}={}){
 validatePeriod(from,to);
 if(!db||typeof db.rpc!=='function'||typeof canView!=='function'||!canView()||element?.school_id!==schoolId||element.is_active!==true)throw Error('تعذر التحقق من صلاحية عرض التقرير.');
 const d=node(doc,'dialog',doc.body);d.className='v72-catalog';d.dir='rtl';d.setAttribute('aria-label','شواهد تمكين الحية');
 const css=node(doc,'style',d);css.textContent='.v72-catalog{box-sizing:border-box;width:min(920px,96vw);max-height:90vh;border:1px solid #bcd3cb;border-radius:16px;padding:0;font:15px/1.65 system-ui,sans-serif;color:#183b32;background:#f6faf8}.v72-catalog::backdrop{background:#16352b88}.v72-catalog *{box-sizing:border-box}.v72-head{position:sticky;top:0;background:#165e4c;color:white;padding:15px 20px;display:flex;justify-content:space-between;align-items:center;gap:12px}.v72-head h2{margin:0;font-size:20px}.v72-catalog button{background:#17654f;color:#fff;border:0;padding:9px 15px;border-radius:9px;font:inherit;font-weight:650;cursor:pointer}.v72-head button{background:white;color:#165e4c}.v72-catalog button:disabled{opacity:.55;cursor:default}.v72-body{padding:18px;overflow-wrap:anywhere}.v72-context{border:1px solid #c5d8d0;padding:14px;border-radius:12px;background:white}.v72-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr));gap:12px;margin:14px 0}.v72-card{background:#fff;border:1px solid #c5d8d0;border-radius:12px;padding:14px}.v72-card h3{margin:0 0 8px;font-size:17px}.v72-status{font-weight:650;color:#29614e}.v72-card p{margin:8px 0}.v72-features{padding-inline-start:20px}.v72-features li{margin:5px 0}.v72-toolbar{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.v72-card summary{cursor:pointer;font-weight:650}.v72-match{padding:10px;border:1px solid #bfd3cb;border-radius:9px;margin-top:10px}@media(max-width:480px){.v72-head,.v72-body{padding:12px}.v72-grid{grid-template-columns:1fr}}';
 const head=node(doc,'header',d);head.className='v72-head';node(doc,'h2',head,'شواهد تمكين الحية');button(doc,head,'إغلاق',()=>d.close());
 const body=node(doc,'main',d);body.className='v72-body';
 const ctx=node(doc,'section',body);ctx.className='v72-context';node(doc,'strong',ctx,schoolName||'المدرسة المحددة');
 node(doc,'p',ctx,'العنصر: '+element.title);node(doc,'p',ctx,'الفترة: '+from+' — '+to);
 const detail=node(doc,'details',ctx);node(doc,'summary',detail,'الأمثلة والتفاصيل المعتمدة');node(doc,'p',detail,element.details||'لا توجد تفاصيل كافية للتحليل.');
 const status=node(doc,'p',body,'جارٍ التحقق من التقارير…');status.setAttribute('role','status');
 const bar=node(doc,'div',body);bar.className='v72-toolbar';const grid=node(doc,'section',body);grid.className='v72-grid';
 let seq=0,catalog=null;
 const live=()=>d.open&&d.isConnected&&canView();
 const refresh=button(doc,bar,'تحديث الآن',()=>void load());
 const analyze=button(doc,bar,'ترشيح وفق المؤشر',()=>void analyzeNow());analyze.disabled=true;
 const matching=node(doc,'section',body);matching.setAttribute('aria-live','polite');
 function render(){
  grid.replaceChildren();for(const item of catalog){
   const row=node(doc,'article',grid);row.className='v72-card';row.dataset.sourceType=item.type;
   node(doc,'h3',row,item.title);const label=node(doc,'p',row,states[item.state]);label.className='v72-status';
   if(['local','remote'].includes(item.adapter)){
    node(doc,'p',row,'السجلات المؤكدة: '+item.confirmedCount+' · تحتاج مراجعة: '+item.reviewCount);
    node(doc,'p',row,'آخر قراءة: '+time(item.generatedAt));
   }
   node(doc,'p',row,item.basis);
   if(item.features.length){
    const panel=node(doc,'details',row);node(doc,'summary',panel,'عرض تفاصيل المحتوى ('+item.features.length+')');
    const ul=node(doc,'ul',panel);ul.className='v72-features';for(const f of item.features)node(doc,'li',ul,f.label+' — '+f.recordsCount+' سجل · '+bases[f.basis]);
   }else if(['local','remote'].includes(item.adapter))node(doc,'p',row,'لا توجد خصائص محتوى مؤكدة قابلة للترشيح في هذه الفترة.');
   if(item.adapter==='protected'&&typeof openProtectedEthics==='function')button(doc,row,'فتح التقرير الحالي',()=>{if(live())openProtectedEthics();});
   if(['local','remote'].includes(item.adapter))node(doc,'p',row,'هذا التقرير الموجز لا يثبت تحقق المؤشر بمفرده، ولا يعتمد أو يربط شاهدًا تلقائيًا.');
  }
 }
 async function load(){
  const ticket=++seq;refresh.disabled=true;analyze.disabled=true;catalog=null;grid.replaceChildren();matching.replaceChildren();status.textContent='جارٍ التحقق من التقارير…';
  try{
   if(!live())return;
   const result=await db.rpc('sd_tamkeen_report_features_v72',{p_sd_school_id:schoolId,p_from:from,p_to:to});
   if(ticket!==seq||!live())return;
   if(result.error)throw Error('لم تتوفر قراءة مصرح بها.');
   catalog=buildFeatureCatalog(result.data,{schoolId,from,to});
   if(typeof requestSupervision==='function'){
    try{
     const remote=await requestSupervision({schoolId,from,to});
     if(ticket!==seq||!live())return;
     catalog=attachSupervision(catalog,remote,{schoolId,from,to});
    }catch{
     if(ticket!==seq||!live())return;
     catalog=catalog.map(x=>x.type==='supervision_report'?{...x,state:'unavailable',basis:'تعذر التحقق من مصدر الإشراف؛ لا يُعرض على أنه خالٍ من السجلات.'}:x);
    }
   }
   render();
   status.textContent='تمت قراءة المصادر المتاحة؛ النتائج للمراجعة وليست اعتمادًا للشواهد.';
   const has=typeof requestAnalysis==='function'&&catalog.some(x=>x.features.length)&&typeof element.details==='string'&&element.details.trim();
   analyze.disabled=!has;
   if(!requestAnalysis)node(doc,'p',matching,'محرك الترشيح لم يُربط بهذه المعاينة بعد؛ تتوفر مراجعة خصائص المحتوى.');
  }catch{if(ticket===seq&&live()){grid.replaceChildren();catalog=null;status.textContent='تعذر قراءة التقارير لهذا الحساب والمدرسة والفترة.';}}
  finally{if(ticket===seq&&live())refresh.disabled=false;}
 }
 async function analyzeNow(){
  if(!catalog||!live()||typeof requestAnalysis!=='function')return;
  const ticket=seq;analyze.disabled=true;matching.replaceChildren();const message=node(doc,'p',matching,'جارٍ مطابقة خصائص المحتوى بالمؤشر…');
  try{
   const input=makeMatchInput(catalog,element,{schoolId,from,to});
   if(!input.candidates.length){message.textContent='لا توجد خصائص محتوى مؤكدة للترشيح.';return;}
   const raw=await requestAnalysis({schoolId,elementId:element.id,from,to});
   if(ticket!==seq||!live())return;
   const validated=validateMatchResult(input,raw);matching.replaceChildren();node(doc,'h3',matching,'نتائج المطابقة للمراجعة');
   for(const item of validated){const row=node(doc,'article',matching);row.className='v72-match';node(doc,'strong',row,catalog.find(x=>x.type===item.sourceType)?.title||item.sourceType);
    node(doc,'p',row,item.state==='supporting_review'?'شاهد مساند يحتاج مراجعة':'لم يُرشّح');node(doc,'p',row,item.reason);
    for(const f of item.features)node(doc,'p',row,'موضع الصلة: '+f.label+' ('+f.recordsCount+' سجل)');
    for(const m of item.missing)node(doc,'p',row,'يحتاج: '+m);
   }
  }catch{if(ticket===seq&&live())message.textContent='تعذر اعتماد نتيجة التحليل؛ راجع المحتوى أو أعد المحاولة.';}
  finally{if(ticket===seq&&live())analyze.disabled=false;}
 }
 d.addEventListener('close',()=>{seq++;catalog=null;clearInterval(scopeMonitor);d.remove();},{once:true});
 d.showModal();const scopeMonitor=setInterval(()=>{if(!live()){grid.replaceChildren();matching.replaceChildren();catalog=null;if(d.open)d.close();else clearInterval(scopeMonitor);}},400);void load();return d;
}
