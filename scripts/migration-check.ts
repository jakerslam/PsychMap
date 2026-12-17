import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {spawnSync} from "node:child_process";
import {PsychMap,Vault,emptyState} from "../src/core.js";
import {Store} from "../src/store.js";
const url=process.env.DATABASE_URL;
if (!url?.includes("psychmap_phase3_migration_test")) throw new Error("Use a fresh disposable migration test database");
const key=randomBytes(32),vault=new Vault(key),store=new Store(url,vault);
const map=new PsychMap(emptyState(),vault),owner={subject:"migration-fixture",app:"owner",owner:true};
try {
  const exists=await store.pool.query("SELECT payload FROM psychmap_state WHERE id=1");
  assert.equal(exists.rowCount,0,"Migration test database must be fresh");
  map.grant(owner,{app:"reader",capabilities:["read_domain"],domains:["preferences"],purposes:["test"],expiresAt:new Date(Date.now()+600000).toISOString()});
  const source=map.submitSource(owner,{externalId:"chat",domain:"preferences",messages:[{id:"1",role:"human",content:"I prefer small tests."}]},"test");
  await map.processSource(owner,source.sourceId,"test");
  const c=map.state.constructs![0];
  map.reviewConstruct(owner,c.id,"confirmed","Prefers small tests in this context.","Clarification");
  await store.pool.query("INSERT INTO psychmap_state(id,payload) VALUES(1,$1)",[vault.seal(JSON.stringify(map.state),"state")]);
  const run=()=>spawnSync(process.execPath,["--import","tsx","src/import-legacy.ts"],{env:{...process.env,PSYCHMAP_KEY_HEX:key.toString("hex")},encoding:"utf8"});
  for(let n=0;n<2;n++){const r=run();assert.equal(r.status,0,r.stderr);}
  await store.transaction(owner.subject,s=>{
    for(const key of ["sources","observations","constructs","grants","runs","audit"] as const) {
      const sort=(v:readonly {id:string}[]|undefined)=>[...(v ?? [])].sort((a,b)=>a.id.localeCompare(b.id));
      assert.deepEqual(sort(s[key]),sort(JSON.parse(JSON.stringify(map.state[key] ?? []))),key);
    }
  });
  assert.equal((await store.pool.query("SELECT id FROM psychmap_state WHERE id=1")).rowCount,1);
  console.log("Legacy source, correction, grant, run and audit migration verified; envelope retained");
} finally {await store.pool.end();}
