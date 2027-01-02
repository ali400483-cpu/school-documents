import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
function keyed(items,key){if(!Array.isArray(items))throw Error('Invalid catalog collection');const m=new Map();for(const x of items){const k=key(x);if(typeof k!=='string'||!k||m.has(k))throw Error('Invalid or duplicate catalog object: '+k);m.set(k,x);}return m;}
export function compareBaseline(expected,actual){
 const errors=[];
 if(!expected||!actual||!Array.isArray(expected.tables)||!Array.isArray(expected.functions))throw Error('Invalid baseline catalog');
 for(const [kind,key] of [['tables',x=>x.name],['functions',x=>x.name+'('+x.args+')']]){
  const e=keyed(expected[kind],key),a=keyed(actual[kind]??[],key);
  for(const [id,want] of e){const got=a.get(id);if(!got){errors.push('Missing '+kind+': '+id);continue;}
   for(const prop of Object.keys(want)){if(!equal(want[prop],got[prop]))errors.push('Drift '+kind+': '+id+' / '+prop);}
  }
  for(const id of a.keys())if(!e.has(id))errors.push('Unexpected '+kind+': '+id);
 }
 return errors;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const file=process.argv[2];if(!file)throw Error('Usage: node scripts/check-v707-staging-baseline.mjs <catalog.json>');
  const manifest=JSON.parse(fs.readFileSync(new URL('../docs/v70.7-staging-baseline.json',import.meta.url),'utf8'));
  assert.equal(manifest.schema_version,1);
  const actual=JSON.parse(fs.readFileSync(file,'utf8'));
  const errors=compareBaseline(manifest.catalog,actual.catalog??actual);
  if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log('PASS: V70.7 baseline catalog matches; no release authorization implied.');
 }catch(error){console.error(error.message);process.exitCode=1;}
}
