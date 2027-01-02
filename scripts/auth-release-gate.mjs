import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

export const requiredChecks=Object.freeze([
  'fresh_login','existing_session','recovery_delivery_and_link',
  'authorized_and_denied_roles','integrated_evidence_report','rollback_readiness'
]);
const root=fileURLToPath(new URL('../',import.meta.url));
export function releaseFingerprint(directory=root){
  const assets=['index.html','live-evidence-v70.mjs','external-evidence-v6816.mjs','wrangler.jsonc','.assetsignore','v71-preview.html','v72-plan-review.mjs','docs/evidence-library/legacy-program-candidates.mjs','supabase/functions/sd-external-match-v6816-v3/index.ts','supabase/functions/sd-external-match-v6816/index.ts'];
  const database=readdirSync(resolve(directory,'database')).filter(v=>v.endsWith('.sql')).map(v=>'database/'+v);
  const h=createHash('sha256');
  for(const name of [...assets,...database].sort()){
    h.update(name+'\0');h.update(createHash('sha256').update(readFileSync(resolve(directory,name))).digest('hex')+'\n');
  }
  return h.digest('hex');
}
export function gateErrors(record,fingerprint){
  const errors=[];
  if(record?.schema_version!==1)errors.push('invalid evidence schema');
  if(record?.artifact_sha256!==fingerprint)errors.push('real validation is not tied to this exact release fingerprint');
  if(record?.environment!=='authorized-preview')errors.push('authorized preview environment not confirmed');
  if(record?.operator_review!=='approved')errors.push('authorized operator review pending');
  for(const check of requiredChecks){
    const value=record?.checks?.[check];
    if(value?.status!=='passed')errors.push(check+': real validation pending or failed');
    else if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value.verified_at??'')||!Number.isFinite(Date.parse(value.verified_at))||
      typeof value.evidence_reference!=='string'||!value.evidence_reference.trim()||
      /(?:bearer\s|password\s*[:=]|access_token|refresh_token|https?:\/\/[^\s]+[?#])/i.test(value.evidence_reference))errors.push(check+': missing or unsafe validation reference');
  }
  return errors;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const fingerprint=releaseFingerprint();
  if(process.argv.includes('--fingerprint'))console.log(fingerprint);
  else{
    const record=JSON.parse(readFileSync(resolve(root,'docs/auth-release-validation.json'),'utf8'));
    const errors=gateErrors(record,fingerprint);
    if(errors.length){
      console.error('RELEASE BLOCKED — do not merge, deploy, or change production.\n'+errors.map(v=>' - '+v).join('\n'));
      process.exitCode=1;
    }else console.log('Recorded real authentication/recovery/release evidence matches this artifact. Human reviewer must confirm evidence provenance before publishing.');
  }
}
