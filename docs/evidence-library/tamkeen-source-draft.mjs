// Server-side contract exercised only with synthetic inputs. No RPC, browser,
// production configuration, model credentials, or persistence.
import {createHash} from 'node:crypto';
import {reviewProposal} from './semantic-library.mjs';
import {buildFeatureCatalog,makeMatchInput,validateMatchResult} from './v72-source-contract/features.mjs';
import {MATCH_PROMPT} from './v72-source-contract/match-service.mjs';
import {attachSupervision} from './v72-source-contract/supervision-source.mjs';
import {validatePeriod} from './v72-source-contract/catalog.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ref=/^[1-9][0-9]*\.[1-9][0-9]*$/;
export const referenceFingerprint=(title,details)=>createHash('md5').update(title+'\x1f'+details,'utf8').digest('hex');
function checkScope({scope,criterion},request,index){
 const {schoolId,elementId}=request;
 if(!scope||scope.version!=='V72-library-scope-fixture-1'||scope.school_id!==schoolId||scope.element_id!==elementId||
  scope.scope_verified!==true||scope.active!==true||scope.authorized_school_management!==true||
  scope.plan_content_access_verified!==false||scope.auto_approval!==false||scope.counts_as_evidence!==false||
  scope.has_official_details!==true||!ref.test(scope.reference_id||'')||
  !criterion||criterion.school_id!==schoolId||criterion.id!==elementId||criterion.is_active!==true||
  typeof criterion.title!=='string'||!criterion.title.trim()||typeof criterion.details!=='string'||!criterion.details.trim())
  throw Error('unverified fixture school and reference scope');
 const fingerprint=referenceFingerprint(criterion.title,criterion.details);
 if(scope.current_fingerprint!==fingerprint||scope.school_criterion_fingerprint!==fingerprint||
  reviewProposal(index,{id:scope.reference_id,currentFingerprint:fingerprint,hasOfficialDetails:true}).state!=='draft_for_human_review')
  throw Error('reference is missing, changed or blocked');
 return {referenceId:scope.reference_id,fingerprint,criterion:{id:elementId,school_id:schoolId,is_active:true,title:criterion.title,details:criterion.details}};
}
// All loaders must be supplied by the trusted fixture harness, not by a web client.
// Scope and canonical criterion must be re-read after the asynchronous match.
export async function reviewTamkeenFixture({request,index,loadScope,loadFeatures,model}={}){
 if(request?.environment!=='synthetic_fixture'||!uuid.test(request.schoolId||'')||!uuid.test(request.elementId||'')||
  typeof request.scanId!=='string'||!request.scanId.trim()||typeof loadScope!=='function'||typeof loadFeatures!=='function')
  throw Error('synthetic fixture scope required');
 const {schoolId,elementId,scanId,from,to}=request;
 const pinned=Object.freeze({schoolId,elementId,scanId,from,to});
 validatePeriod(from,to);
 const initial=checkScope(await loadScope(pinned),pinned,index);
 const data=await loadFeatures(pinned);
 if(!data||!data.payload)throw Error('fixture source unavailable');
 const options={schoolId,from,to};
 let catalog=buildFeatureCatalog(data.payload,options);
 // A remote result may be passed only after independent trusted server-side
 // LIVE mapping in the fixture harness. Unconfigured remains unlinked.
 if(data.supervisionPayload!=null)catalog=attachSupervision(catalog,data.supervisionPayload,options);
 const input=makeMatchInput(catalog,initial.criterion,options);
 // Do not match a clipped or redacted indicator as though it were the original.
 // A protected reference needing redaction requires a separate manual review.
 if(input.criterion.title!==initial.criterion.title||input.criterion.details!==initial.criterion.details)
  throw Error('full official criterion requires separate review');
 let results=[];
 if(input.candidates.length){
  if(typeof model!=='function')throw Error('match engine unavailable');
  results=validateMatchResult(input,await model({system:MATCH_PROMPT,input:structuredClone(input)}));
 }
 const final=checkScope(await loadScope(pinned),pinned,index);
 if(final.referenceId!==initial.referenceId||final.fingerprint!==initial.fingerprint)
  throw Error('reference scope changed during matching');
 const matched=new Map(results.map(r=>[r.sourceType,r]));
 const reports=catalog.map(src=>{
  const match=matched.get(src.type);
  return {sourceType:src.type,state:match?.state??(src.state==='available'?'metadata_only':src.state),
   confirmedCount:src.confirmedCount,reviewCount:src.reviewCount,
   ...(match?{reason:match.reason,features:match.features,missing:match.missing}:{}),
   reviewRequired:true,autoApprove:false,countsAsEvidence:false};
 });
 const supporting=reports.filter(r=>r.state==='supporting_review').length;
 // Counts here refer to source reports, not files or individual records.
 // Structured feature review is weaker than document or practice verification.
 // The protected ethics source and unlinked services always leave open coverage.
 return {version:'V72-library-tamkeen-fixture-1',schoolId,elementId,scanId,referenceFingerprint:initial.fingerprint,
  reports,source:{id:'tamkeen',state:'incomplete',approved:0,direct:0,supporting,
   metadata:reports.filter(r=>r.state==='metadata_only'||r.state==='needs_review').length,
   coverageVerified:false,contentReviewed:results.length>0},
  reviewRequired:true,autoApprove:false,countsAsEvidence:false};
}
