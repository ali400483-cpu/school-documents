import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {driveFolderId,uniqueByHash} from '../external-evidence-v6816.mjs';
const code=fs.readFileSync(new URL('../supabase/functions/sd-external-match-v6816/index.ts',import.meta.url),'utf8').replace(/^import[^\n]*\n/,'').split('Deno.serve(')[0]+'\nexport {profile,scoreResult};';
const {profile,scoreResult}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const e={title:'تدعم المدرسة حصول المعلمين على الرخصة المهنية',details:'توفير مواد تدريبية للرخصة المهنية للمعلمين وتخصيص وقت ودورات تدريبية ونتائج متابعة'};
const good={id:'b',index_state:'read',pages:[{label:'صفحة 2',text:'تم تنفيذ دورة تدريبية للرخصة المهنية للمعلمين. مواد تدريبية للرخصة المهنية، تخصيص وقت، متابعة نتائج وتوقيع المشاركين.'}]};
const model={dimensions:{indicator:30,details:30,examples:20,practice:10,validity:10},reason:'صلة الرخصة المهنية وتدريب المعلمين',locations:[1],missing:[]};
test('Drive URL allowlist',()=>{assert.equal(driveFolderId('https://drive.google.com/drive/folders/abcde1234567890?usp=sharing'),'abcde1234567890');assert.equal(driveFolderId('https://drive.google.com.evil.example/drive/folders/abcde1234567890'),null);assert.equal(driveFolderId('https://drive.google.com/drive/folders/a'),null);assert.equal(driveFolderId('http://drive.google.com/drive/folders/abcde1234567890'),null);});
test('deduplicate across folders by actual file hash',()=>assert.equal(uniqueByHash([{content_sha256:'a'},{content_sha256:'b'},{content_sha256:'a'}]).length,2));
test('reject unrelated document content despite topic of indicator',()=>assert.ok(profile(e,{...good,pages:[{label:'صفحة 1',text:'تم تنفيذ تدريب الطلاب لاختبارات نافس وتحليل نتائج الطلاب'}]},1).rejected));
test('match content and verify actual locations plus validity cap',()=>{const p=profile(e,good,1);assert.ok(p.evidence);const r=scoreResult(good,p,model);assert.equal(r.recommended,true);assert.equal(r.score,95);assert.deepEqual(r.locations,['صفحة 2']);});
test('partial read capped; unreadable excluded',()=>{const f={...good,index_state:'partial'};assert.equal(scoreResult(f,profile(e,f,1),model).score,74);assert.equal(profile(e,{index_state:'unreadable',pages:[]},1),null);});
test('invalid model response never becomes score',()=>{const r=scoreResult(good,profile(e,good,1),{...model,dimensions:{...model.dimensions,indicator:99}});assert.equal(r.score,null);assert.equal(r.recommended,false);});

test('Pilot UI is opt-in and management actions remain behind authorization',()=>{
 const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const m=html.match(/function sdExternalPilotEnabled\(\)\{([^\n]+)\}/);
 assert.ok(m,'pilot parameter function exists');
 const flag=new Function('location',m[1]);
 assert.equal(flag({search:''}),false);
 assert.equal(flag({search:'?external_evidence_pilot=1'}),true);
 assert.equal(flag({search:'?external_evidence_pilot=0'}),false);
 assert.ok(html.includes("if(editable&&sdExternalPilotEnabled())btn(tools,'إدارة المجلدات الخارجية"));
 assert.ok(html.includes("if(!sdExternalPilotEnabled()||!user||!editable||publicView||school?.id!==schoolId)return;"));
});
