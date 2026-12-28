// Quality is a property of inspected evidence, not the completion rate of a schedule.
const isDate = value => typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value+'T00:00:00Z')) && new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
export const riyadhDate = (now=new Date()) => {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');
};
export function planWindow(start,end,asOf){
  if(!isDate(start)||!isDate(end)||!isDate(asOf)||start>end)return 'unknown';
  if(asOf<start)return 'future';
  if(asOf>end)return 'elapsed';
  return 'in_window';
}
export function summarizeUnprovidedPrograms(programs,dates,asOf){
  // These are programme-level planning facts, unrelated to the indicator's quality score.
  const map=new Map((Array.isArray(dates)?dates:[]).map(x=>[String(x.program_id),x]));
  const seen=new Set(),counts={total:0,future:0,in_window:0,elapsed:0,unknown:0};
  for(const p of Array.isArray(programs)?programs:[]){
    const id=String(p?.id??'');if(!id||seen.has(id))continue;seen.add(id);
    const d=map.get(id);
    counts[planWindow(d?.start_date,d?.end_date,asOf)]++;
    counts.total++;
  }
  return counts;
}
export function evidenceIdentity(row){
  // Resolve known duplicate representations only; uncertain identities remain separate.
  if(row?.identity)return row.identity;
  return row?.id??null;
}
function validReview(r){
  return r?.status==='content_excerpt_reviewed'&&r.analysis_basis==='reviewer_supplied_excerpt'&&r.official_score===false&&r.evidence_basis==='independent_evidence'&&Number.isInteger(r.score)&&r.score>=0&&r.score<=100;
}
export function summarizeQuality(rows,results){
  const groups=new Map();
  for(const row of Array.isArray(rows)?rows:[]){
    const identity=evidenceIdentity(row);if(!identity)continue;
    const g=groups.get(identity)||{seen:false,eligible:false,result:null};g.seen=true;
    const result=results?.get?.(row.id);
    if(row.isPotentialEvidence===true)g.eligible=true;
    if(validReview(result)){
      // An actual inspected excerpt can qualify even an initially unverified candidate,
      // and a later evaluation replaces an earlier one, not adds to the denominator.
      g.eligible=true;
      if(!g.result||Number(result.reviewedAt??0)>=Number(g.result.reviewedAt??0))g.result=result;
    }
    groups.set(identity,g);
  }
  const valid=[...groups.values()].filter(x=>x.result).map(x=>x.result.score);
  const available=[...groups.values()].filter(x=>x.eligible).length;
  return {sourceRecords:groups.size,available,reviewed:valid.length,
    waitingForContent:available-valid.length,unverifiedCandidates:groups.size-available,
    qualityAverage:valid.length?Math.round(valid.reduce((a,b)=>a+b,0)/valid.length):null};
}
