// Review-only evidence idea reconciliation; no DB writes, no official evidence or approvals.
export function auditLibrary(preservation,proposals,reconciliation){
 if(!preservation?.approvedAdditions || !Array.isArray(proposals?.entries)||!Array.isArray(reconciliation?.activeTemplate)||!Array.isArray(reconciliation?.additions)||!Array.isArray(reconciliation?.unresolved))throw Error('invalid library input');
 const official=new Map(),draft=new Map(),newDraft=new Map(),blocked=new Map();
 for(const row of reconciliation.activeTemplate){
  if(!Number.isInteger(row.standard)||row.standard<=0||!Array.isArray(row.elements)||!row.elements.length||!Number.isInteger(row.withDetails)||row.withDetails<0||row.withDetails>row.elements.length)throw Error('invalid template shape');
  for(const n of row.elements){if(!Number.isInteger(n)||n<=0)throw Error('invalid element number');const id=row.standard+'.'+n;if(official.has(id))throw Error('duplicate active numeric reference');official.set(id,{standard:row.standard,number:n});}
 }
 for(const e of proposals.entries){if(typeof e?.id!=='string'||typeof e.proposal!=='string'||!e.proposal.trim()||!['draft','pending_reference'].includes(e.status)||draft.has(e.id))throw Error('invalid or duplicate original proposal');draft.set(e.id,e);}
 for(const [id,proposal] of Object.entries(preservation.approvedAdditions)){if(!draft.has(id)||typeof proposal!=='string'||!proposal.trim())throw Error('prior agreed addition lost or invalid');}
 for(const e of reconciliation.additions){if(!official.has(e?.id)||draft.has(e.id)||newDraft.has(e.id)||!['draft_review','pending_reference'].includes(e.status)||typeof e.title!=='string'||!e.title.trim())throw Error('invalid, duplicate or overwriting addition');newDraft.set(e.id,e);}
 for(const e of reconciliation.unresolved){if(!official.has(e?.id)||blocked.has(e.id)||!e.reason)throw Error('invalid unresolved reference');blocked.set(e.id,e);}
 const flag={reviewRequired:true,eligibleForAutoApproval:false,countsAsEvidence:false};
 const rows=[...official].map(([id,number])=>{
  const original=draft.get(id),addition=newDraft.get(id),problem=blocked.get(id);
  const state=problem||original?.status==='pending_reference'||addition?.status==='pending_reference'?'blocked_reference':original||addition?'needs_semantic_review':'missing_proposal';
  return {id,...number,state,referenceMapping:'numeric_candidate_only',original:original||null,addition:addition||null,previouslyAgreedIdea:preservation.approvedAdditions[id]||null,problem:problem||null,...flag};
 });
 const unmatched=[...draft.values()].filter(e=>!official.has(e.id)).map(e=>({...e,state:'unmapped_preserved',...flag}));
 return {summary:{activeReferences:official.size,previouslySaved: draft.size,previouslyNumericallyMatched:[...official.keys()].filter(x=>draft.has(x)).length,addedDrafts:newDraft.size,stillMissing:rows.filter(x=>x.state==='missing_proposal').length,blocked:rows.filter(x=>x.state==='blocked_reference').length,unmappedPreserved:unmatched.length,priorAgreedIdeas:Object.keys(preservation.approvedAdditions).length,templateDetailsPresent:reconciliation.activeTemplate.reduce((a,r)=>a+r.withDetails,0),automaticApprovals:0},rows,unmatched};
}
