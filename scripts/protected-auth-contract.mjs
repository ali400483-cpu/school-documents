import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const root=fileURLToPath(new URL('../', import.meta.url));
const rules=Object.freeze([
  {id:'login_and_recovery_forms',start:'id="loginForm"',end:'id="status" role="status"'},
  {id:'authentication_sdk_loader',start:'async function loadLibrary()',end:'\n'},
  {id:'auth_client_and_session_namespace',start:'const publicView=',end:'const manager='},
  {id:'session_validation_and_school_authorization',start:'async function init(){',end:'\n'},
  {id:'login_logout_handlers',start:"$('authBtn').onclick=",end:"$('create').onsubmit="},
  {id:'password_recovery_handlers_and_redirect',start:'const recoveryRedirect=',end:'if(recoveryRequested&&!publicView)showRecovery();run(init);',includeEnd:true}
]);
export function fingerprints(html){
  const result={};
  for(const {id,start,end,includeEnd} of rules){
    const a=html.indexOf(start);
    if(a<0 || html.indexOf(start,a+start.length)!==-1)throw Error('Protected authentication anchor missing or ambiguous: '+id);
    const b=html.indexOf(end,a+start.length);
    if(b<0)throw Error('Protected authentication end anchor missing: '+id);
    const source=html.slice(a,b+(includeEnd?end.length:0)).replace(/\r\n/g,'\n');
    result[id]=createHash('sha256').update(source).digest('hex');
  }
  return result;
}
export function changes(expected,actual){
  return [...new Set([...Object.keys(expected??{}),...Object.keys(actual??{})])].filter(id=>expected?.[id]!==actual?.[id]);
}
// Only the explicitly approved legacy-to-official URL migration is permitted.
// The old/new section digests bind this exception to the exact existing handler.
// It cannot authorize edits to password logic, roles, SDK, or session handling.
const recoveryId='password_recovery_handlers_and_redirect';
const legacyLine="const recoveryRedirect='https://ali400483-cpu.github.io/school-documents/';";
const officialLine="const recoveryRedirect='https://documents.tamkeen-schools.com/';";
const legacyDigest='d70cdcded70d2c962cf5d40c80b75fbf7de761e42e8ecec18f997e9937276b2b';
const officialDigest='d10de2f75c7f1c0a67ba3d4f6b94b71e79e445e589ca0efd68a44cf8b2e6a5a5';
export function validateBaseTransition(baseHtml,headHtml,recorded,priorRecorded){
  const base=fingerprints(baseHtml), head=fingerprints(headHtml);
  const priorDifferences=priorRecorded?changes(base,priorRecorded):[];
  if(priorDifferences.length)throw Error('Prior protected contract does not match base: '+priorDifferences.join(', '));
  const differences=changes(base,head);
  let expected=base, migrated=false;
  if(differences.length){
    if(differences.length!==1||differences[0]!==recoveryId||base[recoveryId]!==legacyDigest||head[recoveryId]!==officialDigest||baseHtml.split(legacyLine).length!==2){
      throw Error('Unapproved auth contract drift: '+differences.join(', '));
    }
    expected=fingerprints(baseHtml.replace(legacyLine,officialLine));
    if(changes(expected,head).length)throw Error('Recovery migration differs from exact approved URL-only replacement');
    migrated=true;
  }
  const recordDifferences=changes(expected,recorded);
  if(recordDifferences.length)throw Error('Candidate contract does not match protected transition: '+recordDifferences.join(', '));
  return migrated?'official-recovery-url-only':'unchanged';
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const actual=fingerprints(readFileSync(resolve(root,'index.html'),'utf8'));
    if(process.argv.includes('--fingerprints'))console.log(JSON.stringify(actual,null,2));
    else{
      const recorded=JSON.parse(readFileSync(resolve(root,'docs/protected-auth-contract.json'),'utf8'));
      const changed=changes(recorded.fingerprints,actual);
      if(recorded.schema_version!==1||changed.length)throw Error('Protected authentication contract changed: '+changed.join(', ')+'; separate approved auth migration and full actual test required.');
      console.log('PASS: protected login, session, roles, SDK loader and recovery match candidate contract.');
    }
  }catch(error){console.error(error.message);process.exitCode=1;}
}
