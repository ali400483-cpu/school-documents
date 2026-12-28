export const RUBRIC = Object.freeze([
  Object.freeze({id:'indicator', title:'مطابقة المؤشر', max:30}),
  Object.freeze({id:'details', title:'مطابقة التفاصيل', max:30}),
  Object.freeze({id:'examples', title:'الأمثلة الاسترشادية أو ما يعادلها', max:20}),
  Object.freeze({id:'practice', title:'إثبات الممارسة', max:10}),
  Object.freeze({id:'completeness', title:'الاكتمال والصلاحية والحداثة', max:10})
]);
const normalize = v => String(v ?? '').normalize('NFKC').replace(/\s+/gu,' ').trim();
export function checkInput(reference, excerpt){
  if (!normalize(reference?.title) || !normalize(reference?.details))
    return {ready:false, reason:'reference_missing'};
  if(typeof excerpt !== 'string' || normalize(excerpt).length < 40)
    return {ready:false, reason:'content_missing'};
  if(excerpt.length > 12000) return {ready:false, reason:'content_too_long'};
  return {ready:true};
}
export function containsLikelyPrivateIdentifiers(text){
  // Conservative checks only; they cannot detect all personal information.
  return /(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?966|00966|0)[\s-]*5(?:[\s-]*[0-9٠-٩]){8}|(?:^|[^0-9٠-٩])(?:[0-9٠-٩][\s-]*){10,}(?=$|[^0-9٠-٩]))/iu.test(text);
}
// Exclude the literal evaluation fields from the operational-plan document itself.
const planRatingKey = key => /^(?:التقييم|تقييم البرنامج|تقييم الخطة|درجة التقييم|نسبة التقييم|نتيجة تقييم البرنامج)$/u.test(String(key).trim());
export function omitPlanRatings(excerpt){
  const value=String(excerpt??'');
  try{
    const parsed=JSON.parse(value);
    if(parsed&&typeof parsed==='object'){
      const prune=obj=>Array.isArray(obj)?obj.map(prune):obj&&typeof obj==='object'?Object.fromEntries(Object.entries(obj).filter(([k])=>!planRatingKey(k)).map(([k,v])=>[k,prune(v)])):obj;
      return JSON.stringify(prune(parsed));
    }
  }catch{/* prose rather than structured plan data */}
  return value.split(/\r?\n/u).filter(line=>{
    const m=line.match(/^\s*([^:：=]{1,40})\s*[:：=]/u);
    return !(m&&planRatingKey(m[1]));
  }).join('\n').trim();
}
export function evaluateReview(reference, excerpt, review){
  const ready=checkInput(reference,excerpt);
  if(!ready.ready) return {status:ready.reason,score:null,review_required:true};
  if(review?.evidence_basis==='plan_rating_only'||review?.evidence_basis==='insufficient_independent_content') return {status:'independent_content_missing',score:null,review_required:true,official_score:false};
  if(review?.evidence_basis!=='independent_evidence' || !Array.isArray(review.dimensions) || review.dimensions.length!==RUBRIC.length || typeof review.summary!=='string' || !review.summary.trim())
    throw new Error('invalid_model_result');
  const text=normalize(excerpt);
  const ids=new Set();
  const rows=[];
  for(const dim of RUBRIC){
    const r=review.dimensions.find(x=>x?.id===dim.id);
    if(!r || ids.has(r.id) || !Number.isInteger(r.points)||r.points<0||r.points>dim.max||typeof r.reason!=='string'||!r.reason.trim()||typeof r.quote!=='string')
      throw new Error('invalid_model_dimension');
    ids.add(r.id);
    const quote=normalize(r.quote);
    // No points from a title, ungrounded claims or non-verifiable model-generated quotes.
    if((r.points>0 && quote.length<8) || (quote && !text.includes(quote)))
      throw new Error('unverified_quote');
    rows.push({...dim,points:r.points,reason:r.reason.trim().slice(0,600),quote:r.quote.trim().slice(0,700)});
  }
  const score=rows.reduce((sum,r)=>sum+r.points,0);
  return {status:'content_excerpt_reviewed',score,dimensions:rows,summary:review.summary.trim().slice(0,900),
    missing:Array.isArray(review.missing)?review.missing.filter(x=>typeof x==='string'&&x.trim()).slice(0,8).map(x=>x.slice(0,400)):[],
    review_required:true,official_score:false,analysis_basis:'reviewer_supplied_excerpt',evidence_basis:'independent_evidence',source_file_verified:false};
}
