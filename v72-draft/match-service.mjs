import {buildFeatureCatalog,makeMatchInput,validateMatchResult,MATCH_VERSION} from './features.mjs';
import {attachSupervision} from './supervision-source.mjs';
export const MATCH_PROMPT='أنت خبير تقويم مدرسي. المطلوب ترشيح شواهد مساندة للمراجعة لا اعتماد مؤشر. الأساس نص المؤشر وتفاصيله وأمثلته المعتمدة مع خصائص مستخرجة من سجلات موثقة. هذه الخصائص أعداد لحقول وثائق أو مؤشرات ملاحظة أو إجراءات دعم مكتملة، لا نص الوثيقة الكامل ولا درجات الأشخاص ولا دليل تحقق المؤشر. لا تعتبر تطابق عنوان أو عدد السجلات دليلاً. استبعد اختلاف الموضوع والفئة والغرض. لا تعتبر التحضير تنفيذًا أو الملاحظة إثبات إتقان. لكل مصدر أعط kind supporting إذا وجد ارتباط موضوعي واضح بين خصائصه والمتطلب المحدد، وإلا unsuitable. اختر feature_keys من المصدر نفسه فقط؛ اذكر سببًا مرتبطًا بالمؤشر والمثال، وما يحتاج تحققًا، دون اختلاق وقائع أو درجات أو تواريخ. أجب JSON فقط {version:"V72-match-draft-1",results:[{source_type:"...",kind:"supporting"|"unsuitable",reason:"...",feature_keys:["..."],missing:["..."]}]}. لا تمنح اعتمادًا أو تقويمًا للخطة التشغيلية.';
export async function runMatch({payload,supervisionPayload,element,options,model}){
 const base=buildFeatureCatalog(payload,options);
 const catalog=supervisionPayload==null?base:attachSupervision(base,supervisionPayload,options);
 const input=makeMatchInput(catalog,element,options);
 if(!input.candidates.length)return {version:MATCH_VERSION,results:[]};
 if(typeof model!=='function')throw Error('محرك الترشيح غير متاح.');
 // Model receives only the sanitized official criterion plus verified aggregate features.
 const response=await model({system:MATCH_PROMPT,input});
 const validated=validateMatchResult(input,response);
 return {version:MATCH_VERSION,results:validated.map(r=>({source_type:r.sourceType,kind:r.state==='supporting_review'?'supporting':'unsuitable',reason:r.reason,feature_keys:r.features.map(f=>f.key),missing:r.missing}))};
}
