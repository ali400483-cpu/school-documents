// Fixture-only display; no RPC, network calls, approve control or navigation.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function validatePlanProjection(payload,scope){
 const keys=['version','school_id','program_link_id','program_id','element_id','evidence'];
 if(!scope||!exact(payload,keys)||payload.version!=='V72-plan-handoff-fixture-1'||
  !['school_id','program_link_id','program_id','element_id'].every(k=>uuid.test(scope[k]||'')&&payload[k]===scope[k])||
  !Array.isArray(payload.evidence)||payload.evidence.length>1000)throw Error('plan scope or projection invalid');
 const seen=new Set(),sources=new Set();
 return payload.evidence.map(x=>{
  const k=x?.source_kind+':'+x?.source_id;
  if(!exact(x,['id','title','source_kind','source_id','evidence_kind','approved_at'])||!uuid.test(x.id)||!uuid.test(x.source_id)||
   seen.has(x.id)||sources.has(k)||typeof x.title!=='string'||!x.title.trim()||x.title.length>500||
   typeof x.approved_at!=='string'||!Number.isFinite(Date.parse(x.approved_at))||
   !(x.source_kind==='documents'&&x.evidence_kind==='document_reviewed'||x.source_kind==='tamkeen'&&['primary','supporting'].includes(x.evidence_kind)))
   throw Error('invalid approval receipt');
  seen.add(x.id);sources.add(k);return {...x};
 });
}
const labels={document_reviewed:'شاهد وثائقي راجعته الإدارة',supporting:'شاهد مساند معتمد للعرض',primary:'شاهد تمكين معتمد للعرض'};
export function mountPlanEvidenceFixture(doc,parent,{fixtureEnabled=false,scope,payload}={}){
 // Dedicated mount: clear the previous program before any validation or disable.
 parent.replaceChildren();
 if(fixtureEnabled!==true)return null;
 const items=validatePlanProjection(payload,scope);
 const make=(tag,content,owner)=>{const n=doc.createElement(tag);if(content!=null)n.textContent=content;if(owner)owner.append(n);return n;};
 const box=make('section',null);
 box.setAttribute('aria-label','الشواهد المعتمدة للعرض في البرنامج');
 make('h3','الشواهد المعتمدة للعرض',box);
 if(!items.length)make('p','لا توجد شواهد معتمدة للعرض في هذا البرنامج.',box);
 else {
  const list=make('ul',null,box);
  for(const x of items){const li=make('li',null,list);make('strong',x.title,li);make('p',labels[x.evidence_kind],li);}
 }
 make('p','لا يغيّر عرض الشاهد حالة تنفيذ البرنامج أو تقويم الخطة.',box);
 parent.replaceChildren(box);
 return {section:box,count:items.length};
}
