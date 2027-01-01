// Staging-only template, not a deployed edge function. No changes to V71.
// Deploy only as a new function after review; include its neighboring modules.
import {createClient} from 'npm:@supabase/supabase-js@2.49.8';
import {validatePeriod} from './catalog.mjs';
import {runMatch} from './match-service.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
Deno.serve(async req=>{
 const origin=Deno.env.get('V72_ALLOWED_ORIGIN')||'';
 const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,x-client-info,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin'};
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(!origin||req.headers.get('Origin')!==origin)return reply({error:'Origin denied'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 try{
  const authorization=req.headers.get('Authorization');
  if(!authorization?.startsWith('Bearer '))return reply({error:'Unauthorized'},401);
  const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY');
  if(!url||!anon)return reply({error:'Unavailable'},503);
  const db=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const user=await db.auth.getUser();
  if(user.error||!user.data.user||user.data.user.is_anonymous===true)return reply({error:'Unauthorized'},401);
  const bodyText=await req.text();if(bodyText.length>2048)return reply({error:'Invalid request'},400);
  const {school_id:schoolId,element_id:elementId,from,to}=JSON.parse(bodyText);
  if(!uuid.test(schoolId||'')||!uuid.test(elementId||''))return reply({error:'Invalid request'},400);
  try{validatePeriod(from,to);}catch{return reply({error:'Invalid period'},400);}
  const {data:payload,error:fe}=await db.rpc('sd_tamkeen_report_features_v72',{p_sd_school_id:schoolId,p_from:from,p_to:to});
  if(fe||!payload)return reply({error:'School source unavailable'},403);
  const {data:element,error:ee}=await db.from('sd_elements').select('id,school_id,title,details,is_active').eq('school_id',schoolId).eq('id',elementId).eq('is_active',true).maybeSingle();
  if(ee||!element)return reply({error:'Element unavailable'},403);
  const result=await runMatch({payload,element,options:{schoolId,from,to},model:async ({system,input})=>{
   const key=Deno.env.get('OPENAI_API_KEY');if(!key)throw Error('Unavailable');
   const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:Deno.env.get('OPENAI_MODEL')||'gpt-4.1-mini',temperature:0.1,max_completion_tokens:2200,response_format:{type:'json_object'},messages:[{role:'system',content:system},{role:'user',content:JSON.stringify(input)}]}),signal:AbortSignal.timeout(60000)});
   if(!r.ok)throw Error('Analysis failed');
   const v=await r.json();return JSON.parse(v.choices?.[0]?.message?.content||'{}');
  }});
  return reply(result);
 }catch{return reply({error:'تعذر التحقق من نتائج المطابقة'},502);}
});
