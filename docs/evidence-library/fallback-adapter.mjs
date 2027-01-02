import {reviewProposal} from './semantic-library.mjs';
export const SOURCE_IDS=Object.freeze(['existing_evidence','plan','tamkeen','external','manual_reference']);
const statuses=new Set(['complete','incomplete','unavailable','not_linked','metadata_only','available_content_reviewed']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validFingerprint=/^[0-9a-f]{32}$/;
const number=n=>Number.isSafeInteger(n)&&n>=0;
const block=reason=>({state:'blocked',reason,reviewRequired:true,autoApprove:false,countsAsEvidence:false});
export function buildFallbackDecision(index,context,response){
 // This contract needs an authoritative protected backend before any real integration.
 // Never construct authorization from browser claims or use fixture data with real schools.
 if(!context||context.authorized!==true||context.active!==true||context.schoolAdmin!==true||!uuid.test(context.schoolId||'')||!uuid.test(context.elementId||'')||
    !validFingerprint.test(context.currentFingerprint||'')||typeof context.scanId!=='string'||!context.scanId.trim()||context.schoolCriterionFingerprint!==context.currentFingerprint)
  return block('unverified_school_or_criterion');
 if(!response||response.scopeVerified!==true||response.schoolId!==context.schoolId||response.elementId!==context.elementId||response.scanId!==context.scanId||response.referenceFingerprint!==context.currentFingerprint||!Array.isArray(response.sources))return block('inconsistent_source_scope');
 const rows=new Map();
 for(const s of response.sources){
  if(!SOURCE_IDS.includes(s?.id)||rows.has(s.id)||!statuses.has(s.state)||!['approved','direct','supporting','metadata'].every(k=>number(s[k]))||typeof s.coverageVerified!=='boolean'||typeof s.contentReviewed!=='boolean')return block('invalid_source_result');
  // A source with no verified content cannot supply a direct/approved/supporting finding.
  if((s.approved||s.direct||s.supporting)&&!s.contentReviewed)return block('unverified_content_claim');
  rows.set(s.id,s);
 }
 if(rows.size!==SOURCE_IDS.length)return block('missing_source_result');
 const data=SOURCE_IDS.map(id=>rows.get(id));
 const totals=Object.fromEntries(['approved','direct','supporting','metadata'].map(k=>[k,data.reduce((a,r)=>a+r[k],0)]));
 const gaps=data.filter(s=>s.state!=='complete'||!s.coverageVerified||!s.contentReviewed||s.metadata>0).map(r=>({id:r.id,state:r.state,unreviewedMetadata:r.metadata}));
 const library=reviewProposal(index,{id:context.referenceId,currentFingerprint:context.currentFingerprint,hasOfficialDetails:context.hasOfficialDetails});
 const base={totals,gaps,libraryState:library.state,reviewRequired:true,autoApprove:false,countsAsEvidence:false};
 if(totals.approved>0)return {...base,state:'approved_available',message:'توجد شواهد معتمدة مرتبطة؛ راجع كفايتها قبل أي إضافة.'};
 if(totals.direct>0)return {...base,state:'review_direct_first',message:'توجد شواهد محتملة من محتوى مفحوص؛ راجعها قبل طلب شاهد جديد.'};
 if(totals.supporting>0)return {...base,state:'complete_supporting_first',message:'توجد شواهد مساندة تحتاج استكمالًا؛ لا تُعامل كإثبات مكتمل.',...(library.state==='draft_for_human_review'?{proposal:library}:{} )};
 if(gaps.length)return {...base,state:'continue_search',message:'لم يكتمل التحقق من جميع المصادر؛ لا يمكن الجزم بعدم توفر شاهد.'};
 if(library.state!=='draft_for_human_review')return {...base,state:'reference_blocked',reason:library.reason,message:'يحتاج مرجع المؤشر استكمالًا أو مراجعة قبل اقتراح شاهد جديد.'};
 return {...base,state:'propose_missing_evidence',message:'لم يظهر شاهد مناسب في نطاق المصادر المكتملة والمفحوصة. المقترح التالي للاستكمال والمراجعة، وليس شاهدًا منفذًا.',proposal:library};
}
