import {buildCatalog,reviewInputs} from './catalog.mjs';
export const FEATURES_VERSION='V72-features-draft-1',MATCH_VERSION='V72-match-draft-1';
const definitions={
 preparation_report:{basis:'documented_field',prefix:'prep:',keys:['objectives','strategies','teaching_aids','procedures','activities','assessment','differentiation','tasks','family','homework']},
 weekly_plan_report:{basis:'published_field',prefix:'weekly:',keys:['homework','tasks','family']},
 classroom_visit_report:{basis:'observed_indicator',prefix:'observed:'},
 professional_development_report:{basis:'completed_support_action',prefix:'support:'}
};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\u0000-\u001f\u007f]/.test(s);
const exactKeys=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&Object.keys(o).every(x=>keys.includes(x));
function featureKey(d,key){
 if(typeof key!=='string'||!key.startsWith(d.prefix))return false;
 const tail=key.slice(d.prefix.length);return d.keys?d.keys.includes(tail):uuid.test(tail);
}
export function buildFeatureCatalog(payload,options){
 if(!exactKeys(payload,['version','catalog','features'])||payload.version!==FEATURES_VERSION||
  !exactKeys(payload.catalog,['version','school_id','from','to','generated_at','sources'])||
  !Array.isArray(payload.features)||payload.features.length>512)throw Error('نتيجة خصائص المحتوى غير صالحة.');
 const catalog=buildCatalog(payload.catalog,options),byType=new Map(catalog.map(x=>[x.type,x]));
 const seen=new Set(),bySource=new Map();
 for(const row of payload.features){
  if(!exactKeys(row,['source_type','feature_key','label','basis','records_count']))throw Error('حقول محتوى غير مصرح بها.');
  const d=definitions[row.source_type],source=byType.get(row.source_type);
  if(!d||source?.state!=='available'||row.basis!==d.basis||!featureKey(d,row.feature_key)||
   seen.has(row.feature_key)||!clean(row.label,200)||!Number.isSafeInteger(row.records_count)||row.records_count<=0||
   row.records_count>source.confirmedCount)throw Error('خصائص المحتوى لا تطابق المصدر المتحقق.');
  seen.add(row.feature_key);
  if(!bySource.has(row.source_type))bySource.set(row.source_type,[]);
  bySource.get(row.source_type).push({key:row.feature_key,label:row.label,basis:row.basis,recordsCount:row.records_count});
 }
 return catalog.map(x=>({...x,features:bySource.get(x.type)||[]}));
}
const redact=s=>String(s).replace(/https?:\/\/\S+|\S+@\S+\.\S+|(?:\+?\d[\d -]{7,}\d)/g,'[محجوب]').slice(0,4000);
export function makeMatchInput(catalog,element,options){
 const review=reviewInputs(catalog,element,options);
 const candidates=review.candidates.map(c=>{
  const src=catalog.find(x=>x.type===c.sourceType);
  return {...c,features:src.features.map(f=>({...f,label:redact(f.label)}))};
 }).filter(c=>c.features.length>0);
 return {version:MATCH_VERSION,criterion:{id:review.criterion.id,title:redact(review.criterion.title),details:redact(review.criterion.details)},candidates,
  reviewRequired:true,autoApprove:false};
}
// Validate machine outputs; a content feature is not a direct proof of compliance.
// Reason and cited features must come from the same source, no invented rows.
export function validateMatchResult(input,result){
 if(!exactKeys(result,['version','results'])||result.version!==MATCH_VERSION||!Array.isArray(result.results)||
 result.results.length!==input.candidates.length)throw Error('نتائج الترشيح غير مكتملة أو غير متوافقة.');
 const allowed=new Map(input.candidates.map(c=>[c.sourceType,c])),seen=new Set();
 return result.results.map(r=>{
  if(!exactKeys(r,['source_type','kind','reason','feature_keys','missing'])||!allowed.has(r.source_type)||
   seen.has(r.source_type)||!['supporting','unsuitable'].includes(r.kind)||!clean(r.reason,800)||
   !Array.isArray(r.feature_keys)||r.feature_keys.length>12||new Set(r.feature_keys).size!==r.feature_keys.length||
   !Array.isArray(r.missing)||r.missing.length>6||r.missing.some(x=>!clean(x,250)))throw Error('نتيجة الترشيح غير صالحة.');
  const candidate=allowed.get(r.source_type),keys=new Set(candidate.features.map(f=>f.key));
  if(r.feature_keys.some(k=>!keys.has(k))||(r.kind==='supporting'&&(!r.feature_keys.length||!r.missing.length)))throw Error('لم توثق مواضع الصلة أو حدود الإثبات.');
  seen.add(r.source_type);
  return {sourceType:r.source_type,state:r.kind==='supporting'?'supporting_review':'unsuitable',
   reason:redact(r.reason),features:candidate.features.filter(f=>r.feature_keys.includes(f.key)),
   missing:r.missing.map(redact),reviewRequired:true,canAutoApprove:false};
 });
}
