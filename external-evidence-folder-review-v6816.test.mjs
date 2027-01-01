import assert from 'node:assert/strict';
import {openExternalEvidence} from './external-evidence-v6816.mjs';
class El{
 constructor(tag){this.tagName=tag;this.children=[];this.style={};this.events={};this.value='';this.checked=false;this.disabled=false;this.hidden=false;this.open=false;this._text='';}
 set textContent(t){this._text=String(t);this.children=[];}
 get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
 append(...cs){for(const c of cs){c.parent=this;this.children.push(c)}}
 setAttribute(k,v){this[k]=v;}
 addEventListener(k,fn){this.events[k]=fn;}
 replaceChildren(...cs){this.children=[];this.append(...cs);}
 get isConnected(){return this===body||!!this.parent?.isConnected;}
 remove(){if(this.parent){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null}}
 showModal(){this.open=true;}
 close(){this.open=false;this.events.close?.({});}
 scrollIntoView(){}
 querySelectorAll(q){const tags=q.split(',');return all(this,x=>tags.includes(x.tagName));}
}
const body=new El('body');
globalThis.document={body,createElement:t=>new El(t),createTextNode:t=>{const n=new El('#text');n.textContent=t;return n}};
globalThis.localStorage={getItem:()=>null,setItem:()=>{}};globalThis.confirm=()=>true;
function all(root,fn){const out=[];for(const c of root.children){if(fn(c))out.push(c);out.push(...all(c,fn));}return out;}
function node(root,tag,text){const n=all(root,x=>x.tagName===tag&&x.textContent===text)[0];assert.ok(n,'missing: '+tag+' '+text);return n}
function dialogs(){return all(body,x=>x.tagName==='dialog')}
const file=(id,folder,school,name,state,hash=id)=>({id,folder_id:folder,school_id:school,file_name:name,relative_path:name,object_path:school+'/'+folder+'/'+id+'.pdf',content_sha256:hash,index_state:state,present:true});
const mock={
 sd_external_folders:[{id:'f1',school_id:'a',name:'التوجيه الطلابي',kind:'local',archived:false,last_sync_at:null},{id:'f2',school_id:'a',name:'التطوع',kind:'drive',archived:false,last_sync_at:'2027-01-01'},{id:'secret',school_id:'b',name:'مدرسة أخرى',kind:'local',archived:false}],
 sd_external_files:[file('1','f1','a','تقرير إرشادي.pdf','partial'),file('2','f2','a','تقرير تطوع.pdf','read'),file('3','f2','a','غير مقروء.pdf','unreadable'),file('4','secret','b','ملف مدرسة أخرى.pdf','read'),file('5','f2','a','نسخة تقرير إرشادي.pdf','partial','1')],
 sd_evidence:[]
};
const signed=[],queries=[];
const db={from(table){let r=mock[table].slice();const q={select(){return q},eq(k,v){queries.push([table,k,v]);r=r.filter(x=>x[k]===v);return q},order(){return q},range(a,b){r=r.slice(a,b+1);return q},then(resolve){return Promise.resolve({data:r}).then(resolve)}};return q},storage:{from(bucket){return {async createSignedUrl(path,expiry){signed.push([bucket,path,expiry]);return {data:{signedUrl:'https://test.invalid/preview'}}}}}},functions:{async invoke(_,req){return {data:{success:true,results:req.body.file_ids.map(id=>({file_id:id,score:id==='2'?95:2,recommended:id==='2',reason:'اختبار'}))}}}}};
const args={db,schoolId:'a',userId:'u',element:{id:'e1',title:'مؤشر اختباري'}};
await openExternalEvidence(args);
const main=dialogs()[0];
let pick=all(main,x=>x.tagName==='section'&&x.children[0]?.textContent==='ترشيح شواهد للعنصر من جميع المجلدات')[0];
assert.ok(pick.textContent.includes('تقرير إرشادي.pdf'));
assert.ok(pick.textContent.includes('غير مقروء.pdf'));
assert.ok(!main.textContent.includes('ملف مدرسة أخرى.pdf'));
let only=all(pick,x=>x.tagName==='input'&&x.type==='checkbox')[0];assert.equal(only.checked,false);
only.checked=true;only.onchange();assert.ok(!pick.textContent.includes('تقرير إرشادي.pdf'));
only.checked=false;only.onchange();assert.ok(pick.textContent.includes('تقرير إرشادي.pdf'));
await node(pick,'button','تحليل محتوى المجلدات').onclick();assert.ok(pick.textContent.includes('95/100'));
only=all(pick,x=>x.tagName==='input'&&x.type==='checkbox')[0];only.checked=true;only.onchange();assert.ok(pick.textContent.includes('تقرير تطوع.pdf'));assert.ok(!pick.textContent.includes('تقرير إرشادي.pdf'));
const details=node(main,'summary','استعراض ملفات المجلد (1)').parent;details.open=true;details.events.toggle();assert.ok(details.textContent.includes('تقرير إرشادي.pdf'));
await node(details,'button','معاينة الملف').onclick();assert.deepEqual(signed,[['sd-external-evidence','a/f1/1.pdf',300]]);dialogs().at(-1).close();
await node(details,'button','اختيار في قائمة الشواهد').onclick();assert.ok(pick.textContent.includes('تقرير إرشادي.pdf'));assert.ok(!pick.textContent.includes('تقرير تطوع.pdf'));assert.equal(all(pick,x=>x.tagName==='select')[0].value,'f1');
main.close();
await openExternalEvidence({...args,element:null});
const management=dialogs()[0];const details2=node(management,'summary','استعراض ملفات المجلد (1)').parent;details2.open=true;details2.events.toggle();assert.ok(details2.textContent.includes('تقرير إرشادي.pdf'));assert.ok(!management.textContent.includes('ملف مدرسة أخرى.pdf'));
assert.ok(queries.filter(x=>x[1]==='school_id').every(x=>x[2]==='a'));
console.log('PASS: default all files, unreadable files, recommendation toggle, scoring refresh, incomplete local folder browse, private preview, folder-specific selection, management mode, school filter (synthetic DOM/DB)');
