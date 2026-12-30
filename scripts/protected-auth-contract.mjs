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
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const actual=fingerprints(readFileSync(resolve(root,'index.html'),'utf8'));
    if(process.argv.includes('--fingerprints'))console.log(JSON.stringify(actual,null,2));
    else{
      const recorded=JSON.parse(readFileSync(resolve(root,'docs/protected-auth-contract.json'),'utf8'));
      const changed=changes(recorded.fingerprints,actual);
      if(recorded.schema_version!==1||changed.length)throw Error('Protected authentication contract changed: '+changed.join(', ')+'; separate approved auth migration and full actual test required.');
      console.log('PASS: protected login, session, roles, SDK loader and recovery contract unchanged.');
    }
  }catch(error){console.error(error.message);process.exitCode=1;}
}
