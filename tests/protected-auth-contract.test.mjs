import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fingerprints,changes,validateBaseTransition} from '../scripts/protected-auth-contract.mjs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const baseline=JSON.parse(readFileSync(new URL('../docs/protected-auth-contract.json',import.meta.url),'utf8')).fingerprints;
test('candidate protected contract matches the page',()=>assert.deepEqual(changes(baseline,fingerprints(html)),[]));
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
    ["const recoveryRedirect='https://documents.tamkeen-schools.com/'","const recoveryRedirect='https://example.invalid/'",'password_recovery_handlers_and_redirect'],
    ['id="loginForm"','id="renamedLoginForm"','anchor']
  ];
  for(const [old,next,expected] of mutations){
    const revised=html.replace(old,next);
    assert.notEqual(revised,html);
    if(expected==='anchor')assert.throws(()=>fingerprints(revised),/anchor missing/i);
    else assert.ok(changes(baseline,fingerprints(revised)).includes(expected),expected);
  }
});
test('base-to-candidate migration permits the official URL alone, even with a prior protected manifest',()=>{
  const old=html.replace("const recoveryRedirect='https://documents.tamkeen-schools.com/';","const recoveryRedirect='https://ali400483-cpu.github.io/school-documents/';");
  const prior=fingerprints(old);
  assert.deepEqual(changes(prior,baseline),['password_recovery_handlers_and_redirect']);
  assert.equal(validateBaseTransition(old,html,baseline,prior),'official-recovery-url-only');
  assert.equal(validateBaseTransition(html,html,baseline,baseline),'unchanged');
  assert.throws(()=>validateBaseTransition(old,html,prior,prior),/Candidate contract/);
  assert.throws(()=>validateBaseTransition(old,html,baseline,baseline),/Prior protected contract/);
});
test('migration rejects all additional auth drift, unapproved targets, or reversal even if locally re-fingerprinted',()=>{
  const old=html.replace("const recoveryRedirect='https://documents.tamkeen-schools.com/';","const recoveryRedirect='https://ali400483-cpu.github.io/school-documents/';");
  const cases=[
    html.replace('signInWithPassword','fixtureLogin'),
    html.replace('resetPasswordForEmail','fixtureReset'),
    html.replace("const recoveryRedirect='https://documents.tamkeen-schools.com/'","const recoveryRedirect='https://example.invalid/'"),
    html.replace('school-documents-auth-v12','school-documents-auth-v13')
  ];
  for(const candidate of cases){
    assert.notEqual(candidate,html);
    assert.throws(()=>validateBaseTransition(old,candidate,fingerprints(candidate),fingerprints(old)),/Unapproved auth contract drift/);
  }
  assert.throws(()=>validateBaseTransition(html,old,fingerprints(old),baseline),/Unapproved auth contract drift/);
});
