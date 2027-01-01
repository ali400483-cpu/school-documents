import {validatePeriod} from './catalog.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const version='V72-supervision-draft-1';
const labels=Object.freeze({
 'supervision:clean_classrooms':'متابعة نظافة الفصول',
 'supervision:clean_ground_corridors':'متابعة نظافة الساحات والممرات',
 'supervision:clean_toilets':'متابعة نظافة دورات المياه',
 'supervision:clean_stairs':'متابعة نظافة السلالم',
 'supervision:classroom_discipline':'متابعة الانضباط داخل الفصول',
 'supervision:student_safety':'متابعة سلامة الطلاب',
 'supervision:electrical_safety':'متابعة السلامة الكهربائية',
 'supervision:school_safety':'متابعة السلامة المدرسية',
 'supervision:school_facilities':'متابعة المرافق المدرسية'
});
const count=v=>Number.isSafeInteger(v)&&v>=0;
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&Object.keys(value).every(k=>keys.includes(k));
function checkShared(payload,scope,keys){
 validatePeriod(scope.from,scope.to);
 if(!exact(payload,keys)||payload.version!==version||payload.source_type!=='supervision_report'||
  payload.from!==scope.from||payload.to!==scope.to||!Number.isFinite(Date.parse(payload.generated_at))||typeof payload.generated_at!=='string'||
  !count(payload.confirmed_count)||!count(payload.review_count)||!Array.isArray(payload.features)||payload.features.length>Object.keys(labels).length)
  throw Error('تعذر التحقق من تقرير الإشراف والفترة.');
 const seen=new Set();
 for(const f of payload.features){
  if(!exact(f,['feature_key','records_count'])||!Object.hasOwn(labels,f.feature_key)||seen.has(f.feature_key)||
   !count(f.records_count)||f.records_count===0||f.records_count>payload.confirmed_count)throw Error('خصائص الإشراف غير صالحة.');
  seen.add(f.feature_key);
 }
}
// Only call server-side after source-documents authorization and independent LIVE mapping.
export function bindSupervisionToDocuments(raw,{schoolId,externalSchoolId,platformId,from,to}){
 if(![schoolId,externalSchoolId,platformId].every(x=>uuid.test(x||'')))throw Error('نطاق غير متحقق.');
 checkShared(raw,{from,to},['version','source_type','external_school_id','platform_id','from','to','generated_at','confirmed_count','review_count','features']);
 if(raw.external_school_id!==externalSchoolId||raw.platform_id!==platformId)throw Error('المصدر من مدرسة مختلفة.');
 const {external_school_id,platform_id,...safe}=raw;
 return {...safe,school_id:schoolId};
}
// Browser receives only the document school identifier, counts, and fixed feature keys.
export function attachSupervision(catalog,payload,{schoolId,from,to}){
 if(!Array.isArray(catalog)||!uuid.test(schoolId||''))throw Error('نطاق التقرير غير صالح.');
 checkShared(payload,{from,to},['version','source_type','school_id','from','to','generated_at','confirmed_count','review_count','features']);
 if(payload.school_id!==schoolId||catalog.some(x=>x.adapter==='local'&&x.schoolId!==schoolId))throw Error('المصدر من مدرسة مختلفة.');
 if(catalog.filter(x=>x.type==='supervision_report').length!==1)throw Error('مصدر الإشراف غير متاح.');
 return catalog.map(x=>x.type!=='supervision_report'?x:{
  ...x,adapter:'remote',schoolId,from,to,generatedAt:payload.generated_at,
  state:payload.confirmed_count>0?'available':payload.review_count>0?'needs_review':'empty',
  confirmedCount:payload.confirmed_count,reviewCount:payload.review_count,
  basis:'تكليف مكتمل وتقرير ميداني مرسل في الفصل والمدرسة والفترة المرتبطة. لا تثبت الملاحظة تحقق المؤشر بمفردها.',
  features:payload.features.map(f=>({key:f.feature_key,label:labels[f.feature_key],basis:'observed_supervision_indicator',recordsCount:f.records_count})),
  reviewRequired:true,eligibleForAutoApproval:false
 });
}
