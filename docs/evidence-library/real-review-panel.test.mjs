import test from 'node:test';
import assert from 'node:assert/strict';
import {readPlanReview,renderPlanReview,readPrivatePreview} from '../../v72-plan-review.mjs';
import {createHash} from 'node:crypto';
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const scope={schoolId:id(1),elementId:id(2)},program=id(3),folder=id(4),file=id(5),docId=id(6);
const title='Synthetic criterion',details='Synthetic official examples',fingerprint=createHash('sha256').update(title+'\n'+details).digest('hex');
const sourceKey='program-file:'+program+':'+ 'a'.repeat(32);
function fixture(){
 const tables={sd_elements:[{id:scope.elementId,school_id:scope.schoolId,title,details,is_active:true}],
  sd_evidence:[{id:docId,school_id:scope.schoolId,element_id:scope.elementId,title:'Private record',is_published:false,external_content_sha256:null}],
  sd_external_folders:[{id:folder,school_id:scope.schoolId,archived:false,last_sync_at:null,name:'Synthetic folder',kind:'drive'}],
  sd_external_files:[{id:file,school_id:scope.schoolId,folder_id:folder,file_name:'Reviewed candidate',content_sha256:'a'.repeat(64),index_state:'partial',present:true,indexed_at:'2027-01-01T00:00:00Z',object_path:scope.schoolId+'/'+folder+'/fixture.pdf'}],
  sd_external_assessments:[{school_id:scope.schoolId,element_id:scope.elementId,file_id:file,content_sha256:'a'.repeat(64),criterion_hash:fingerprint,engine_version:'V68.16-content-features-3',result:{file_id:file,indexed_at:'2027-01-01T00:00:00Z',engine_version:'V68.16-content-features-3',recommended:true,score:99,reason:'Synthetic saved explanation',locations:['Page 1']}}]};
 const bridge={enabled:true,allowed:true,links:[{id:id(7),sd_school_id:scope.schoolId,element_id:scope.elementId,source_key:sourceKey}],sources:[{source_key:sourceKey,kind:'program_file',program_id:program,program_title:'Synthetic program',path:'private/source'}]};
 const manager={version:'V67.12',school_id:scope.schoolId,elements:[{id:scope.elementId,standard_number:9,element_number:2}],program_links:[]};
 const calls=[];
 const db={supabaseUrl:'https://example.test',storage:{from(bucket){return {async createSignedUrl(path,seconds){calls.push(['signed',bucket,path,seconds]);return {data:{signedUrl:'https://example.test/storage/v1/object/sign/'+bucket+'/'+path+'?token=synthetic'}};}};}},rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:name==='sd_plan_bridge_load_v65'?bridge:manager}},
 from(name){calls.push(['select',name]);let data=tables[name];return {select(){return this},eq(k,v){data=data.filter(x=>x[k]===v);return this},order(){return this},async range(start,end){return {data:data.slice(start,end+1)}}};}};
 return {db,calls,tables,bridge,manager};
}
const args=f=>({db:f.db,scope,isCurrentScope:()=>true,enabled:true});
test('real-review adapter reads existing program and sources, saved reason without score or storage path',async()=>{
 const f=fixture(),r=await readPlanReview(args(f));assert.equal(r.programs[0].programId,program);assert.equal(r.external.length,1);assert.equal(r.external[0].indexState,'partial');
 assert.equal(r.existingDocuments.length,1);assert.equal(r.coverage.incompleteFolders,1);assert.equal(r.coverage.coverageVerified,false);
 assert.equal(r.autoApprove,false);assert.ok(!JSON.stringify(r).includes('score'));assert.equal(r.external[0].reason,'Synthetic saved explanation');assert.equal(r.external[0].locations[0],'Page 1');assert.ok(!JSON.stringify(r).includes('fixture.pdf'));
 assert.ok(!JSON.stringify(r).includes('private/source'));assert.deepEqual(f.calls.filter(x=>x[0]==='rpc').map(x=>x[1]),['sd_plan_bridge_load_v65','sd_plan_manager_details_v67']);
});
test('no fresh assessment or no matching revision is never a candidate',async()=>{
 const f=fixture();f.tables.sd_external_assessments[0].result.indexed_at='old';
 const r=await readPlanReview(args(f));assert.equal(r.external.length,1);assert.equal(r.external[0].kind,'external_pending');assert.equal(r.external[0].reason,'');assert.equal(r.coverage.remaining,1);
});
test('blocked when disabled, unauthorized, or scope changed; no read while disabled',async()=>{
 const f=fixture();await assert.rejects(readPlanReview({...args(f),enabled:false}));assert.equal(f.calls.length,0);
 await assert.rejects(readPlanReview({...args(f),isCurrentScope:()=>false}));assert.equal(f.calls.length,0);
 f.bridge.allowed=false;await assert.rejects(readPlanReview(args(f)));assert.ok(!f.calls.some(x=>x[1]==='sd_evidence'));
});
test('different criterion revision during read rejects result',async()=>{
 const f=fixture();let k=0;const old=f.db.from;
 f.db.from=name=>{if(name==='sd_elements'&&++k===2)f.tables.sd_elements[0].details='changed';return old(name);};
 await assert.rejects(readPlanReview(args(f)));
});
function fake(){const make=tag=>({tag,children:[],textContent:'',value:'',append(n){this.children.push(n)},replaceChildren(){this.children=[]},setAttribute(){}});return {createElement:make};}
const all=n=>[n,...n.children.flatMap(all)];
test('review selection changes display only and explicitly labels partial and unapproved',async()=>{
 const f=fixture(),r=await readPlanReview(args(f)),d=fake(),p=d.createElement('div'),ui=renderPlanReview(d,p,r);
 ui.programSelect.value=program;ui.programSelect.onchange();ui.filter.value='external_candidate';ui.filter.onchange();all(ui.list).find(x=>x.tag==='button'&&x.textContent==='اختيار للمراجعة').onclick();
 assert.ok(all(p).some(x=>x.textContent.includes('القراءة جزئية')&&x.textContent.includes('لم يتم حفظ')));
 assert.ok(!all(p).some(x=>x.tag==='button'&&/اعتماد|حفظ|ربط/.test(x.textContent)));assert.ok(all(p).some(x=>x.textContent.includes('البحث غير مكتمل')));
});

test('all unique files are visible by classification; duplicates, archived and other-school files excluded',async()=>{
 const f=fixture(),base=f.tables.sd_external_files[0];
 const add=(n,hash,state='read',extra={})=>({...base,id:id(n),file_name:'File '+n,content_sha256:hash.repeat(64),index_state:state,...extra});
 f.tables.sd_external_files.push(add(10,'b'),add(11,'c','unreadable'),add(12,'d'),add(13,'a','partial'),add(14,'e','read',{school_id:id(88)}),add(15,'f','read',{folder_id:id(90)}),add(16,'1'));
 f.tables.sd_evidence[0].external_content_sha256='d'.repeat(64);
 f.tables.sd_external_assessments.push({...f.tables.sd_external_assessments[0],file_id:id(16),content_sha256:'1'.repeat(64),result:{...f.tables.sd_external_assessments[0].result,file_id:id(16),recommended:false,supporting:false}});
 const r=await readPlanReview(args(f));
 assert.equal(r.external.length,5);assert.deepEqual(r.external.map(x=>x.kind),['external_candidate','external_linked','external_pending','external_other','external_unreadable']);
 assert.equal(r.coverage.analyzed,2);assert.equal(r.coverage.remaining,1);assert.equal(r.coverage.files,5);
 const d=fake(),p=d.createElement('div'),ui=renderPlanReview(d,p,r);
 ui.search.value='File 10';ui.search.oninput();assert.equal(ui.list.children.length,1);assert.ok(all(ui.list).some(x=>x.textContent==='File 10'));
 ui.filter.value='external_candidate';ui.filter.onchange();assert.ok(all(ui.list).some(x=>x.textContent.includes('لا توجد ملفات')));
 ui.search.value='';ui.search.oninput();assert.ok(all(ui.list).some(x=>x.textContent==='Reviewed candidate'));
 ui.folderFilter.value='registered';ui.folderFilter.onchange();assert.ok(all(ui.list).some(x=>x.textContent.includes('لا توجد ملفات')));
});
test('private preview requires fresh protected scope, storage prefix and matching revision',async()=>{
 const f=fixture(),r=await readPlanReview(args(f)),item=r.external[0];
 const get=()=>readPrivatePreview({...args(f),item});
 assert.match(await get(),/^https:\/\/example\.test\/storage\/v1\/object\/sign\//);
 assert.equal(f.calls.find(x=>x[0]==='signed')[3],300);
 const base=f.tables.sd_external_files[0];base.object_path=id(99)+'/'+folder+'/fixture.pdf';
 await assert.rejects(get());base.object_path=scope.schoolId+'/'+folder+'/fixture.pdf';
 base.indexed_at='changed';await assert.rejects(get());base.indexed_at=item.indexedAt;
 f.bridge.allowed=false;await assert.rejects(get());assert.equal(f.calls.filter(x=>x[0]==='signed').length,1);
});
test('private preview rejects unknown origin and revoked scope after signing',async()=>{
 const f=fixture(),r=await readPlanReview(args(f)),item=r.external[0];
 f.db.storage.from=()=>({createSignedUrl:async()=>({data:{signedUrl:'https://evil.test/file?token=synthetic'}})});
 await assert.rejects(readPrivatePreview({...args(f),item}));
 let active=true;f.db.storage.from=()=>({createSignedUrl:async()=>{active=false;return {data:{signedUrl:'https://example.test/file?token=synthetic'}};}});
 await assert.rejects(readPrivatePreview({...args(f),item,isCurrentScope:()=>active}));
});
