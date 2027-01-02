import test from 'node:test';import assert from 'node:assert/strict';
import {legacyMetadataSummaries,draftReadAllowed,readExternalDraftSummary} from './v71-source-bridge.mjs';
const school='00000000-0000-0000-0000-000000000001',other='00000000-0000-0000-0000-000000000099',element={id:'00000000-0000-0000-0000-000000000002',school_id:school,title:'Synthetic',details:'Synthetic details'};
const origin='http://localhost:8080',dbUrl='http://127.0.0.1:54321',config={enabled:true,origin,dbUrl};
test('legacy metadata suggestions never become direct evidence or verified empty results',()=>{
 const r=legacyMetadataSummaries({analysis:{recommendations:[{source_kind:'plan'},{source_kind:'live'}],manual_count:0},planLinked:true,tamkeenConnected:true,manualConnected:true,existingCount:0});
 assert.deepEqual(r.map(x=>x.metadata),[0,1,1,0]);assert.ok(r.every(x=>x.state==='metadata_only'&&x.direct===0&&x.approved===0&&!x.coverageVerified&&!x.contentReviewed));
 assert.equal(legacyMetadataSummaries({planLinked:false}).find(x=>x.id==='plan').state,'not_linked');
});
test('bridge is blocked for official and deployed preview origins and remote databases',()=>{
 assert.equal(draftReadAllowed(config,{origin,dbUrl}),true);
 assert.equal(draftReadAllowed(config,{origin,dbUrl:'https://tuojlwdfqoiohkkcuqqj.supabase.co'}),false);
 for(const front of ['https://school-documents-v71-preview.ali400483.workers.dev','https://documents.tamkeen-schools.com'])assert.equal(draftReadAllowed({enabled:true,origin:front,dbUrl},{origin:front,dbUrl}),false);
});
test('local read-only adapter calls actual external summary without analysis or writes, isolates other-school files',async()=>{
 const fs={sd_external_folders:[{id:'f',school_id:school,archived:false,last_sync_at:null},{id:'foreign',school_id:other,archived:false,last_sync_at:null}],sd_external_files:[{id:'a',school_id:school,folder_id:'f',present:true,content_sha256:'hash-a',index_state:'read',indexed_at:'now'},{id:'b',school_id:other,folder_id:'foreign',present:true,content_sha256:'hash-b',index_state:'partial',indexed_at:'now'}],sd_evidence:[],sd_external_assessments:[]};
 let queries=[],writes=0;
 const db={from(t){if(!fs[t])throw Error('unexpected table');let matched=fs[t];const q={select(){return q},eq(k,v){matched=matched.filter(r=>r[k]===v);queries.push([t,k,v]);return q},order(){return q},range(s,e){return Promise.resolve({data:matched.slice(s,e+1),error:null})},insert(){writes++;throw Error('write attempted')},update(){writes++;throw Error('write attempted')}};return q},functions:{invoke(){throw Error('analysis attempted')}}};
 const r=await readExternalDraftSummary({config,origin,dbUrl,db,schoolId:school,element,canView:()=>true});assert.equal(r.source.state,'incomplete');assert.equal(r.coverage.activeFolders,1);assert.equal(r.coverage.indexedUniqueFiles,1);assert.equal(r.coverage.remainingAnalysis,1);assert.equal(r.source.coverageVerified,false);assert.equal(writes,0);assert.ok(queries.filter(x=>x[1]==='school_id').every(x=>x[2]===school));
 await assert.rejects(readExternalDraftSummary({config,origin,dbUrl,db,schoolId:school,element:{...element,school_id:other},canView:()=>true}),/scope/);
});
