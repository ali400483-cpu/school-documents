// Review-only adapter for existing protected V65/V67 RPC responses.
// No new link, approval, task, document publication or assessment is written.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sourceKey=/^(program-url|program-file|program-legacy-file):([0-9a-f-]{36}):([0-9a-f]{32})$/i;
const types=Object.freeze({'program-url':'program_url','program-file':'program_file','program-legacy-file':'program_file'});
const statuses=new Set(['suggested','approved','rejected']);
function verifyScope({schoolId,elementId}={}){
 if(!uuid.test(schoolId||'')||!uuid.test(elementId||''))throw Error('unverified school or criterion');
}
export function legacyProgramCandidates(bridge,manager,scope){
 verifyScope(scope);
 const {schoolId,elementId}=scope;
 if(bridge?.enabled!==true||bridge?.allowed!==true||!Array.isArray(bridge?.links)||!Array.isArray(bridge?.sources)||
  manager?.version!=='V67.12'||manager.school_id!==schoolId||!Array.isArray(manager.elements)||manager.elements.length!==1||
  manager.elements[0]?.id!==elementId||!Array.isArray(manager.program_links))
  throw Error('protected source scope missing or invalid');
 const criterion=manager.elements[0];
 if(!Number.isSafeInteger(criterion.standard_number)||criterion.standard_number<1||!Number.isSafeInteger(criterion.element_number)||criterion.element_number<1)
  throw Error('invalid reference');
 const sources=new Map();
 for(const s of bridge.sources){
  if(typeof s?.source_key!=='string'||sources.has(s.source_key))throw Error('duplicate or invalid source result');
  sources.set(s.source_key,s);
 }
 const existing=new Map();
 for(const l of manager.program_links){
  if(l?.sd_school_id!==schoolId||l?.element_id!==elementId||!uuid.test(l?.id||'')||!uuid.test(l?.program_id||'')||
   existing.has(l.program_id)||!statuses.has(l.status))throw Error('invalid current program association');
  existing.set(l.program_id,l.status);
 }
 const grouped=new Map(),seenLinks=new Set(),seenSources=new Set();
 let unresolved=0,notProgram=0;
 for(const l of bridge.links){
  if(l?.sd_school_id!==schoolId||!uuid.test(l?.id||'')||!uuid.test(l?.element_id||'')||typeof l?.source_key!=='string'||seenLinks.has(l.id))
   throw Error('cross-school, duplicate or invalid legacy relationship');
  seenLinks.add(l.id);
  if(l.element_id!==elementId)continue;
  const m=sourceKey.exec(l.source_key);
  if(!m){if(/^(program-url|program-file|program-legacy-file):/i.test(l.source_key))unresolved++;else notProgram++;continue;}
  const s=sources.get(l.source_key),programId=m[2];
  if(!uuid.test(programId)||!s||s.program_id!==programId||s.kind!==types[m[1]]||
   typeof s.program_title!=='string'||!s.program_title.trim()||s.program_title.length>500){unresolved++;continue;}
  if(seenSources.has(l.source_key))continue;
  seenSources.add(l.source_key);
  let row=grouped.get(programId);
  if(!row){row={programId,title:s.program_title,reference:criterion.standard_number+'.'+criterion.element_number,
   existingAssociation:existing.get(programId)||'none',verifiedLegacySources:0};grouped.set(programId,row);}
  else if(row.title!==s.program_title)throw Error('inconsistent program identity');
  row.verifiedLegacySources++;
 }
 const candidates=[...grouped.values()].map(row=>({...row,
  state:row.existingAssociation==='approved'?'existing_approved_relation':row.existingAssociation==='rejected'?'previously_rejected':row.existingAssociation==='suggested'?'existing_review_candidate':'review_candidate',
  requiresHumanReview:true,countsAsEvidence:false,autoApprove:false}));
 return {schoolId,elementId,reference:criterion.standard_number+'.'+criterion.element_number,candidates,
  unresolvedLegacyLinks:unresolved,nonProgramLinks:notProgram,coverageVerified:false,reviewRequired:true,autoApprove:false};
}
// Do not activate in a public session. The supplied callback is the existing
// authenticated page's scope check; actual authorization is enforced by RPCs.
export async function readLegacyProgramCandidates({db,scope,isCurrentScope,enabled=false}={}){
 verifyScope(scope);
 if(enabled!==true||typeof db?.rpc!=='function'||typeof isCurrentScope!=='function'||!isCurrentScope(scope))throw Error('authorized read-only review required');
 const pinned=Object.freeze({schoolId:scope.schoolId,elementId:scope.elementId});
 const [bridge,manager]=await Promise.all([
  db.rpc('sd_plan_bridge_load_v65',{p_sd_school_id:pinned.schoolId}),
  db.rpc('sd_plan_manager_details_v67',{p_school_id:pinned.schoolId,p_element_id:pinned.elementId})
 ]);
 if(!isCurrentScope(pinned)||bridge?.error||manager?.error)throw Error('source unavailable or scope changed');
 return legacyProgramCandidates(bridge?.data,manager?.data,pinned);
}
