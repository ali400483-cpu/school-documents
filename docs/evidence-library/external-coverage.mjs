// Aggregate coverage only. Does not change OAuth, importing, approvals or source records.
export function externalCoverage({folders,files,readyCount,results,attachedCount=0,analysisError=null}){
 if(!Array.isArray(folders)||!Array.isArray(files)||!Number.isSafeInteger(readyCount)||readyCount<0||!(results instanceof Map)||!Number.isSafeInteger(attachedCount)||attachedCount<0)throw Error('invalid coverage input');
 const incompleteFolders=folders.filter(f=>!f.last_sync_at).length;
 const unreadable=files.filter(f=>f.index_state==='unreadable').length;
 const partial=files.filter(f=>f.index_state!=='read'&&f.index_state!=='unreadable').length;
 const remaining=Math.max(0,readyCount-results.size);
 const uncertainResults=[...results.values()].filter(r=>!r||!Number.isFinite(r.score)).length;
 const reasons=[];
 if(incompleteFolders)reasons.push('import_incomplete');
 if(unreadable||partial)reasons.push('content_not_fully_readable');
 if(remaining)reasons.push('analysis_incomplete');
 if(analysisError||uncertainResults)reasons.push('analysis_uncertain');
 if(results.size>readyCount)reasons.push('analysis_counts_inconsistent');
 if(attachedCount)reasons.push('attached_evidence_requires_separate_review');
 // Import exclusions are not persisted as a verified manifest in V71.
 // Even a complete analysis of readable indexed files cannot prove absence in every folder.
 if(folders.length)reasons.push('exclusions_manifest_unverified');
 return {state:folders.length===0?'not_linked':reasons.some(x=>x!=='exclusions_manifest_unverified'&&x!=='attached_evidence_requires_separate_review')?'incomplete':'available_content_reviewed',activeFolders:folders.length,incompleteFolders,indexedUniqueFiles:files.length,partialFiles:partial,unreadableFiles:unreadable,remainingAnalysis:remaining,uncertainResults,attachedFingerprints:attachedCount,knownExcludedCount:null,coverageVerified:false,reasons};
}
