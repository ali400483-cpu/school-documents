// New isolated LIVE staging endpoint, never deployed by this draft.
// Caller token belongs to Documents staging, not an arbitrary LIVE project.
// Source scope is resolved via the authenticated Documents RPC; LIVE service
// credentials stay inside this endpoint, never in browser or Documents project.
import {createClient} from 'npm:@supabase/supabase-js@2.49.8';
import {validatePeriod} from './catalog.mjs';
import {bindSupervisionToDocuments} from './supervision-source.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const production=new Set(['tuojlwdfqoiohkkcuqqj','hnpssbfoioxnbgkefacm','qorcescvkfhwgqgphzcj']);
function project(url:string|undefined){
 if(!url)return null;
 try{const parsed=new URL(url),ref=parsed.hostname.match(/^([a-z0-9]+)\.supabase\.co$/)?.[1];
  return parsed.protocol==='https:'&&parsed.origin===url&&ref&&!production.has(ref)?ref:null;
 }catch{return null;}
}
Deno.serve(async req=>{
 const allowed=Deno.env.get('V72_ALLOWED_ORIGIN')||'';
 const cors={'Access-Control-Allow-Origin':allowed,'Access-Control-Allow-Headers':'authorization,apikey,x-client-info,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin'};
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(!allowed||req.headers.get('Origin')!==allowed)return reply({error:'Origin denied'},403);
 try{const u=new URL(allowed);if(u.origin!==allowed||/(^|\.)tamkeen-schools\.com$/i.test(u.hostname))return reply({error:'Unavailable'},503);}catch{return reply({error:'Unavailable'},503);}
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 try{
  const documentsUrl=Deno.env.get('V72_DOCUMENTS_URL'),documentsKey=Deno.env.get('V72_DOCUMENTS_ANON_KEY'),platformId=Deno.env.get('V72_DOCUMENTS_PLATFORM_ID');
  const liveUrl=Deno.env.get('SUPABASE_URL'),liveKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),sourceProject=project(documentsUrl);
  if(!documentsUrl||!documentsKey||!platformId||!uuid.test(platformId)||!sourceProject||!liveUrl||!liveKey||!project(liveUrl)||documentsUrl===liveUrl)return reply({error:'Staging unavailable'},503);
  const authorization=req.headers.get('Authorization');if(!authorization?.startsWith('Bearer '))return reply({error:'Unauthorized'},401);
  const input=await req.text();if(input.length>1024)return reply({error:'Invalid request'},400);
  const body=JSON.parse(input);
  if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).sort().join(',')!=='from,school_id,to'||!uuid.test(body.school_id||''))return reply({error:'Invalid request'},400);
  const {school_id:schoolId,from,to}=body;
  try{validatePeriod(from,to);}catch{return reply({error:'Invalid period'},400);}
  const source=createClient(documentsUrl,documentsKey,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const user=await source.auth.getUser();
  if(user.error||!user.data.user||user.data.user.is_anonymous===true)return reply({error:'Unauthorized'},401);
  const scope=await source.rpc('sd_tamkeen_supervision_scope_v72',{p_sd_school_id:schoolId});
  if(scope.error||typeof scope.data!=='string'||!uuid.test(scope.data))return reply({error:'School mapping unavailable'},403);
  const externalSchoolId=scope.data;
  const live=createClient(liveUrl,liveKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const result=await live.rpc('tl_evidence_supervision_v72',{p_platform_id:platformId,p_external_school_id:externalSchoolId,p_source_project:sourceProject,p_from:from,p_to:to});
  if(result.error||!result.data)return reply({error:'Source unavailable'},403);
  // Recheck scope before returning, so a revoked user cannot use an old response.
  const current=await source.rpc('sd_tamkeen_supervision_scope_v72',{p_sd_school_id:schoolId});
  if(current.error||current.data!==externalSchoolId)return reply({error:'School mapping changed'},403);
  return reply(bindSupervisionToDocuments(result.data,{schoolId,externalSchoolId,platformId,from,to}));
 }catch{return reply({error:'Source unavailable'},502);}
});
