// V72 draft: closed, school-scoped catalog of aggregate source reports.
// This does not change the protected V71 report, recommend evidence or approve links.
export const VERSION = 'V72-catalog-draft-1';
const registry = Object.freeze([
  {type:'ethics_report', title:'السلوك الوظيفي وأخلاقيات المهنة', adapter:'protected', basis:'تقرير السلوك الوظيفي المعتمد سابقًا؛ مستقل عن هذا الكتالوج.'},
  {type:'classroom_visit_report',title:'الزيارات الصفية والتقويم التربوي',adapter:'local',basis:'الزيارات المعتمدة المرتبطة بمعلمي المدرسة وفق الربط الحالي.'},
  {type:'preparation_report',title:'التحضير الذكي',adapter:'local',basis:'تحضيرات معتمدة أو منشورة مرتبطة بحصة محددة ومدرسة واحدة.'},
  {type:'weekly_plan_report',title:'الخطط الأسبوعية',adapter:'local',basis:'بنود منشورة في خطة منشورة، مرتبطة بحصة ومدرسة واحدة. تعارض النشر يحتاج مراجعة.'},
  {type:'professional_development_report',title:'التطوير المهني',adapter:'local',basis:'خطط دعم مكتملة ومعتمدة؛ لا تثبت أثر التطوير بمفردها.'},
  {type:'ejtaz_report',title:'اجتاز',adapter:'unlinked',basis:'يلزم إثبات ارتباط البنك/الجلسة بالمدرسة تاريخيًا، دون نقل بيانات الطلاب.'},
  {type:'supervision_report',title:'الإشراف اليومي',adapter:'unlinked',basis:'يلزم ربط معتمد بمصدر المدرسة والفصل الدراسي والتحقق من التقارير.'}
].map(Object.freeze));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validDate(v){
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
  const d=new Date(v+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
}
function count(v){return Number.isSafeInteger(v)&&v>=0;}
export function validatePeriod(from,to){
  if(!validDate(from)||!validDate(to)||to<from||(Date.parse(to)-Date.parse(from))/86400000>366)
    throw Error('فترة التقرير غير صالحة.');
}
export function buildCatalog(payload,{schoolId,from,to}={}){
  validatePeriod(from,to);
  if(!uuid.test(schoolId||'')||!payload||payload.version!==VERSION||payload.school_id!==schoolId||
    payload.from!==from||payload.to!==to||typeof payload.generated_at!=='string'||!Number.isFinite(Date.parse(payload.generated_at))||
    !Array.isArray(payload.sources))throw Error('تعذر التحقق من نطاق المدرسة والفترة وإصدار الكتالوج.');
  const local=new Set(registry.filter(x=>x.adapter==='local').map(x=>x.type)), seen=new Map();
  for(const row of payload.sources){
    if(!row||!local.has(row.source_type)||seen.has(row.source_type)||!count(row.confirmed_count)||!count(row.review_count)||
      Object.keys(row).some(key=>!['source_type','confirmed_count','review_count'].includes(key)))
      throw Error('نتيجة المصدر غير صالحة أو تحتوي بيانات غير مصرح بها.');
    seen.set(row.source_type,row);
  }
  if(seen.size!==local.size)throw Error('الكتالوج غير مكتمل؛ لا تعرض نتائج جزئية على أنها مكتملة.');
  return registry.map(def=>{
    if(def.adapter!=='local')return {...def,state:def.adapter,confirmedCount:null,reviewCount:null};
    const row=seen.get(def.type);
    return {...def,state:row.confirmed_count>0?'available':row.review_count>0?'needs_review':'empty',
      confirmedCount:row.confirmed_count,reviewCount:row.review_count,schoolId,from,to,generatedAt:payload.generated_at,
      reviewRequired:true,eligibleForAutoApproval:false};
  });
}
// The next layer must interpret the exact criterion and its official examples.
// Aggregate workflow counts are only evidence of the workflow itself, not proof of an educational indicator.
export function reviewInputs(catalog,element,{schoolId}={}){
  if(!uuid.test(schoolId||'')||element?.school_id!==schoolId||element?.is_active!==true||!uuid.test(element?.id||'')||
    typeof element?.title!=='string'||!element.title.trim()||typeof element?.details!=='string'||!element.details.trim())
    throw Error('يلزم عنصر نشط من المدرسة نفسها وأمثلة وتفاصيل المؤشر.');
  if(!Array.isArray(catalog)||catalog.some(x=>['local','remote'].includes(x.adapter)&&x.schoolId!==schoolId))
    throw Error('المصدر من مدرسة مختلفة.');
  return {criterion:{id:element.id,title:element.title,details:element.details},
    candidates:catalog.filter(x=>['local','remote'].includes(x.adapter)&&x.state==='available').map(x=>({
      sourceType:x.type,title:x.title,recordsCount:x.confirmedCount,basis:x.basis,period:{from:x.from,to:x.to},
      evidenceKind:'supporting',needsContentReview:true
    })),reviewRequired:true,autoApprove:false};
}
