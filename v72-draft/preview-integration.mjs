import {loadCriterion} from './criterion.mjs';
import {validatePeriod} from './catalog.mjs';
import {openV72Catalog} from './catalog-view.mjs';
// Opt-in only. A new staging origin and project must be reviewed explicitly.
// Known production projects may never be used by this preview integration.
const productionProjects=new Set(['tuojlwdfqoiohkkcuqqj','hnpssbfoioxnbgkefacm','qorcescvkfhwgqgphzcj']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function stagingAllowed(config,{origin,dbUrl}={}){
 if(!config||typeof config!=='object'||config.origin!==origin||config.dbUrl!==dbUrl)return false;
 try{
  const front=new URL(origin),db=new URL(dbUrl);
  if(front.origin!==origin||db.origin!==dbUrl)return false;
  if(front.hostname==='localhost'||front.hostname==='127.0.0.1')return db.hostname==='localhost'||db.hostname==='127.0.0.1';
  if(front.protocol!=='https:'||db.protocol!=='https:'||/(^|\.)tamkeen-schools\.com$/i.test(front.hostname))return false;
  const project=db.hostname.match(/^([a-z0-9]+)\.supabase\.co$/i)?.[1]?.toLowerCase();
  return !!project&&!productionProjects.has(project);
 }catch{return false;}
}
function el(doc,tag,parent,text){const n=doc.createElement(tag);if(text)n.textContent=text;if(parent)parent.append(n);return n;}
function todaySaudi(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const n=k=>parts.find(p=>p.type===k)?.value;return n('year')+'-'+n('month')+'-'+n('day');
}
export function defaultPeriod(now=new Date()){
 const to=todaySaudi(now),start=new Date(to+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-29);
 return {from:start.toISOString().slice(0,10),to};
}
export function mountV72Preview(doc,{config,origin,dbUrl,db,parent,schoolId,schoolName,elementId,canView,now=new Date()}={}){
 if(!stagingAllowed(config,{origin,dbUrl})||!parent||!db||typeof db.rpc!=='function'||typeof canView!=='function'||
    !canView()||!uuid.test(schoolId||'')||!uuid.test(elementId||''))return null;
 const box=el(doc,'section',parent);box.dataset.v72Preview='true';el(doc,'h3',box,'التقارير الحية لجميع خدمات تمكين — معاينة');
 el(doc,'p',box,'قراءة ومطابقة للمراجعة فقط؛ لا تُضاف الشواهد تلقائيًا.');
 const defaults=defaultPeriod(now),form=el(doc,'form',box);form.style.cssText='display:flex;gap:8px;align-items:end;flex-wrap:wrap';
 function input(label,value){const l=el(doc,'label',form,label),i=el(doc,'input',l);i.type='date';i.required=true;i.value=value;l.style.cssText='display:flex;flex-direction:column';return i;}
 const start=input('من',defaults.from),end=input('إلى',defaults.to);const open=el(doc,'button',form,'عرض التقارير الحية');open.type='submit';
 const status=el(doc,'p',box);status.setAttribute('role','status');
 let active=false,child=null;
 const live=()=>box.isConnected&&canView();
 form.addEventListener('submit',async ev=>{
  ev.preventDefault();if(active||child?.open||!live())return;
  const from=start.value,to=end.value;
  try{validatePeriod(from,to);}catch{status.textContent='اختر فترة صحيحة لا تتجاوز 366 يومًا.';return;}
  active=true;open.disabled=true;status.textContent='جارٍ التحقق من المؤشر…';
  try{
   const element=await loadCriterion(db,{schoolId,elementId});if(!live())return;
   // Only a staging build may invoke this new edge; no legacy functions are touched.
   const requestAnalysis=typeof db.functions?.invoke==='function'?async scope=>{
    if(!live()||scope.schoolId!==schoolId||scope.elementId!==elementId||scope.from!==from||scope.to!==to)throw Error('تغير نطاق المعاينة.');
    const result=await db.functions.invoke('sd-tamkeen-match-v72',{body:{school_id:schoolId,element_id:elementId,from,to}});
    if(!live()||result.error)throw Error('تعذر تحليل التقارير لهذا الحساب.');
    return result.data;
   }:undefined;
   child=openV72Catalog(doc,{db,schoolId,schoolName,element,from,to,canView:live,requestAnalysis});
   status.textContent='';
   child.addEventListener('close',()=>{child=null;},{once:true});
  }catch{if(live())status.textContent='تعذر فتح المعاينة؛ راجع تفاصيل المؤشر أو صلاحيات الحساب.';}
  finally{active=false;if(box.isConnected)open.disabled=false;}
 });
 return box;
}
