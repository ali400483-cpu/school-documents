import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {compareBaseline} from '../scripts/check-v707-staging-baseline.mjs';
const {catalog}=JSON.parse(fs.readFileSync(new URL('../docs/v70.7-staging-baseline.json',import.meta.url),'utf8'));
test('known charter baseline has all required RLS tables and restricted RPCs',()=>{
 assert.equal(catalog.tables.length,9);assert.equal(catalog.functions.length,11);
 assert.ok(catalog.tables.every(t=>t.rls===true&&/^[a-f0-9]{32}$/.test(t.policy_fingerprint)));
 assert.ok(catalog.functions.every(f=>f.anon_execute===false&&/^[a-f0-9]{32}$/.test(f.definition_fingerprint)));
 assert.deepEqual(compareBaseline(catalog,catalog),[]);
});
test('empty branch must fail before reviewed migrations',()=>{
 const result=compareBaseline(catalog,{tables:[],functions:[]});
 assert.equal(result.length,20);assert.match(result.join(' '),/t360_school_memberships/);
});
test('detect missing column, altered policy, removed RLS and broadened RPC',()=>{
 const actual=structuredClone(catalog);
 actual.tables[0].columns.pop();actual.tables[0].rls=false;actual.tables[0].policy_fingerprint='0'.repeat(32);actual.functions[0].anon_execute=true;
 const result=compareBaseline(catalog,actual).join(' ');
 for(const field of ['columns','rls','policy_fingerprint','anon_execute'])assert.ok(result.includes(field));
});
test('detect definition changes, constraint drift and duplicate object',()=>{
 const actual=structuredClone(catalog);actual.functions[0].definition_fingerprint='0'.repeat(32);actual.tables[0].constraints.pop();
 assert.match(compareBaseline(catalog,actual).join(' '),/definition_fingerprint/);assert.match(compareBaseline(catalog,actual).join(' '),/constraints/);
 actual.tables.push(actual.tables[0]);assert.throws(()=>compareBaseline(catalog,actual),/duplicate/);
});
test('detect default and grant changes',()=>{
 const actual=structuredClone(catalog);actual.tables[0].columns[0].default_fingerprint=null;actual.tables[0].acl_fingerprint='0'.repeat(32);
 assert.match(compareBaseline(catalog,actual).join(' '),/acl_fingerprint/);assert.match(compareBaseline(catalog,actual).join(' '),/columns/);
});
