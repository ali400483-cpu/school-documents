// One canonical criterion for browser and edge, obtained through the existing school-scoped RPC.
// Suggestions are intentionally excluded until their official approval status can be verified.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean=s=>typeof s==='string'?s.trim():'';
export function criterionFromDetail(detail,{schoolId,elementId}={}){
 if(typeof detail==='string'){try{detail=JSON.parse(detail)}catch{throw Error('تعذر قراءة تفاصيل المؤشر.');}}
 if(!uuid.test(schoolId||'')||!uuid.test(elementId||'')||!detail||detail.element_id!==elementId)
  throw Error('تعذر التحقق من العنصر والمدرسة.');
 const title=clean(detail.title),parts=[...new Set([clean(detail.details),clean(detail.template_details)].filter(Boolean))];
 if(!title||!parts.length)throw Error('لا تتوفر تفاصيل معتمدة كافية لترشيح شاهد.');
 return {id:elementId,school_id:schoolId,is_active:true,title,details:parts.join('\n\n')};
}
export async function loadCriterion(db,scope){
 if(!db||typeof db.rpc!=='function')throw Error('تعذر قراءة المؤشر.');
 const result=await db.rpc('sd_tamkeen_element_details_v684',{p_sd_school_id:scope.schoolId,p_element_id:scope.elementId});
 if(!result||result.error)throw Error('تعذر قراءة تفاصيل المؤشر لهذا الحساب.');
 return criterionFromDetail(result.data,scope);
}
