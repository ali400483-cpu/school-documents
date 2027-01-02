import {analyzeExternalSource,uniqueByHash} from '../../external-evidence-v6816.mjs';
import {externalCoverage} from './external-coverage.mjs';
const number=n=>Number.isSafeInteger(n)&&n>=0;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const base=(id,state,metadata=0)=>({id,state,approved:0,direct:0,supporting:0,metadata,coverageVerified:false,contentReviewed:false});
// The legacy AI result is metadata/description based. It cannot establish evidence absence
// or an approved/direct content finding, even when it reports zero recommendations.
export function legacyMetadataSummaries({analysis,planLinked,tamkeenConnected,manualConnected,existingCount}={}){
 const ok=Array.isArray(analysis?.recommendations);
 const count=kind=>ok?analysis.recommendations.filter(r=>kind.includes(r?.source_kind)).length:0;
 return [
  base('existing_evidence',number(existingCount)?'metadata_only':'unavailable',number(existingCount)?existingCount:0),
  base('plan',planLinked===false?'not_linked':planLinked===true&&ok?'metadata_only':'unavailable',planLinked===true?count(['plan']):0),
  base('tamkeen',tamkeenConnected===false?'not_linked':tamkeenConnected===true&&ok?'metadata_only':'unavailable',tamkeenConnected===true?count(['tamkeen','live']):0),
  base('manual_reference',manualConnected===false?'not_linked':manualConnected===true&&number(analysis?.manual_count)?'metadata_only':'unavailable',manualConnected===true&&number(analysis?.manual_count)?analysis.manual_count:0)
 ];
}
function localOrigin(v){try{const u=new URL(v);return u.origin===v&&['http:','https:'].includes(u.protocol)&&['127.0.0.1','localhost'].includes(u.hostname);}catch{return false;}}
export function draftReadAllowed(config,{origin,dbUrl}={}){
 // The candidate bridge is restricted to local staging. Explicitly do not activate it on
 // production or the currently deployed preview, even if a browser flag is changed.
 return config?.enabled===true&&config.origin===origin&&config.dbUrl===dbUrl&&localOrigin(origin)&&localOrigin(dbUrl);
}
async function readRows(db,table,filter,columns){
 const result=[];
 for(let start=0;;start+=500){const r=await filter(db.from(table).select(columns)).order('id',{ascending:true}).range(start,start+499);
  if(r?.error||!Array.isArray(r?.data))throw Error('unable to read scoped source');result.push(...r.data);if(r.data.length<500)break;}
 return result;
}
export async function readExternalDraftSummary({config,origin,dbUrl,db,schoolId,element,canView}={}){
 if(!draftReadAllowed(config,{origin,dbUrl})||typeof canView!=='function'||!canView()||!uuid.test(schoolId||'')||element?.school_id!==schoolId||!uuid.test(element?.id||''))throw Error('local authorized draft scope required');
 const folders=await readRows(db,'sd_external_folders',q=>q.eq('school_id',schoolId).eq('archived',false),'id,last_sync_at');
 const ids=new Set(folders.map(f=>f.id));
 const files=uniqueByHash((await readRows(db,'sd_external_files',q=>q.eq('school_id',schoolId).eq('present',true),'id,folder_id,content_sha256,index_state')).filter(f=>ids.has(f.folder_id)));
 const links=await readRows(db,'sd_evidence',q=>q.eq('school_id',schoolId).eq('element_id',element.id),'id,external_content_sha256');
 const attached=new Set(links.map(l=>l.external_content_sha256).filter(Boolean));
 const reviewed=await analyzeExternalSource({db,schoolId,element,analyze:false});
 if(!canView())throw Error('scope no longer valid');
 const readyCount=files.filter(f=>f.index_state!=='unreadable'&&!attached.has(f.content_sha256)).length;
 const attachedCount=files.filter(f=>attached.has(f.content_sha256)).length;
 const mismatch=reviewed.files!==files.length||reviewed.eligible!==readyCount;
 const c=externalCoverage({folders,files,readyCount,results:reviewed.results,attachedCount,analysisError:mismatch?'snapshot_changed':reviewed.error});
 // This is an incomplete legacy observation, not a signed server attestation.
 // Verified saved analysis results can guide review, but no approval is inferred.
 const good=[...reviewed.results.values()].filter(x=>Number.isFinite(x.score));
 return {source:{id:'external',state:c.state,approved:0,direct:mismatch?0:good.filter(x=>x.recommended===true).length,supporting:mismatch?0:good.filter(x=>x.recommended!==true&&x.supporting===true).length,metadata:0,coverageVerified:false,contentReviewed:!mismatch},coverage:c,snapshotChanged:mismatch};
}
