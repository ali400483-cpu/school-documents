import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fingerprints,changes} from '../scripts/protected-auth-contract.mjs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const baseline=JSON.parse(readFileSync(new URL('../docs/protected-auth-contract.json',import.meta.url),'utf8')).fingerprints;
test('protected baseline unchanged',()=>assert.deepEqual(changes(baseline,fingerprints(html)),[]));
test('an unrelated live-evidence text update does not touch the auth boundary',()=>{
  const revised=html.replace('ترشيح الشاهد الحي','ترشيح الشاهد الحي - fixture');
  assert.notEqual(revised,html);
  assert.deepEqual(changes(baseline,fingerprints(revised)),[]);
});
test('credential flow, session namespace, authorization, SDK and recovery drift block release',()=>{
  const mutations=[
    ['signInWithPassword','fixtureLogin','login_logout_handlers'],
    ['school-documents-auth-v12','school-documents-auth-v13','auth_client_and_session_namespace'],
    ["members.some(m=>m.role==='school_admin')","members.some(m=>m.role==='fixture_role')",'session_validation_and_school_authorization'],
    ['@supabase/supabase-js@2','@supabase/supabase-js@3','authentication_sdk_loader'],
    ["const recoveryRedirect='https://ali400483-cpu.github.io/school-documents/'","const recoveryRedirect='https://example.invalid/'",'password_recovery_handlers_and_redirect'],
    ['id="loginForm"','id="renamedLoginForm"','anchor']
  ];
  for(const [old,next,expected] of mutations){
    const revised=html.replace(old,next);
    assert.notEqual(revised,html);
    if(expected==='anchor')assert.throws(()=>fingerprints(revised),/anchor missing/i);
    else assert.ok(changes(baseline,fingerprints(revised)).includes(expected),expected);
  }
});
