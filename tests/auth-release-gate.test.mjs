import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requiredChecks,gateErrors} from '../scripts/auth-release-gate.mjs';
const fingerprint='a'.repeat(64);
const good=()=>({schema_version:1,artifact_sha256:fingerprint,environment:'authorized-preview',operator_review:'approved',checks:Object.fromEntries(requiredChecks.map(check=>[check,{status:'passed',verified_at:'2026-12-30T06:30:00Z',evidence_reference:'secure operator review record'}]))});
test('verified evidence for exact release can pass structure gate',()=>assert.deepEqual(gateErrors(good(),fingerprint),[]));
test('pending/failed actual mail, session, login, or report cannot pass',()=>{for(const check of requiredChecks){for(const status of ['pending','failed']){const record=good();record.checks[check].status=status;assert.ok(gateErrors(record,fingerprint).some(x=>x.startsWith(check+':')));}}});
test('changed code fingerprint or missing operator approval blocks',()=>{const record=good();record.operator_review='pending';assert.equal(gateErrors(record,'b'.repeat(64)).length,2);});
test('missing evidence reference or date and token-bearing reference block',()=>{for(const data of [{verified_at:null},{evidence_reference:''},{evidence_reference:'https://example.invalid/?access_token=fixture'}]){const record=good();Object.assign(record.checks.fresh_login,data);assert.ok(gateErrors(record,fingerprint).some(x=>x.startsWith('fresh_login:')));}});

import {readFileSync} from 'node:fs';
test('release fingerprint includes both runtime evidence-library modules',()=>{
 const source=readFileSync(new URL('../scripts/auth-release-gate.mjs',import.meta.url),'utf8');
 for(const path of ['v72-plan-review.mjs','docs/evidence-library/legacy-program-candidates.mjs'])assert.ok(source.includes("'"+path+"'"));
});
