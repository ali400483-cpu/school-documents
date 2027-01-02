// Draft, offline-only library review. No database writes or automatic evidence approval.
const numeric=/^[1-9][0-9]*\.[1-9][0-9]*$/;
const fingerprint=/^[0-9a-f]{32}$/;
export function buildSemanticIndex(reconciliation,review){
 if(!Array.isArray(reconciliation?.activeTemplate)||!review||review.status!=='review_only_not_published'||!Array.isArray(review.records)||!review.sourceCatalog)throw Error('invalid draft library');
 const active=new Set(),index=new Map();
 for(const row of reconciliation.activeTemplate)for(const n of row.elements){const id=row.standard+'.'+n;if(active.has(id)||!numeric.test(id))throw Error('invalid template key');active.add(id);}
 const explicitlyBlocked=new Set(reconciliation.unresolved.map(x=>x.id));
 for(const r of review.records){
  if(!active.has(r?.id)||index.has(r.id)||!fingerprint.test(r.referenceFingerprint)||typeof r.requirements!=='string'||!r.requirements.trim()||!Array.isArray(r.sourceCandidates)||!r.sourceCandidates.length||new Set(r.sourceCandidates).size!==r.sourceCandidates.length||r.sourceCandidates.some(x=>!Object.hasOwn(review.sourceCatalog,x)))throw Error('invalid draft record');
  if(r.sourceConnectionVerified!==false||r.autoApproval!==false||r.countsAsEvidence!==false)throw Error('draft must not imply verified evidence');
  if(r.reviewState!==(r.referenceIssue?'blocked_reference':'proposal_requirements_drafted')||r.referenceIssue&&!['missing_details','title_details_conflict'].includes(r.referenceIssue)||explicitlyBlocked.has(r.id)&&!r.referenceIssue)throw Error('invalid reference hold');
  index.set(r.id,Object.freeze({...r,sourceCandidates:Object.freeze([...r.sourceCandidates])}));
 }
 if(index.size!==active.size)throw Error('incomplete draft');
 return index;
}
export function reviewProposal(index,{id,currentFingerprint,hasOfficialDetails}={}){
 const record=index.get(id);
 const blocked=reason=>({state:'blocked',reason,reviewRequired:true,autoApproval:false,countsAsEvidence:false});
 if(!record)return blocked('unmapped_reference');
 if(!fingerprint.test(currentFingerprint||'')||record.referenceFingerprint!==currentFingerprint)return blocked('reference_changed_or_unverified');
 if(hasOfficialDetails!==true||record.referenceIssue)return blocked(record.referenceIssue||'missing_details');
 return {state:'draft_for_human_review',id,requirements:record.requirements,sourceCandidates:[...record.sourceCandidates],sourceConnectionVerified:false,reviewRequired:true,autoApproval:false,countsAsEvidence:false};
}
