import assert from "node:assert/strict";
import {randomBytes,randomUUID} from "node:crypto";
import {Store} from "../src/store.js";
import {PsychMap,Vault} from "../src/core.js";
if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.includes("psychmap_phase3_test")) throw new Error("Use the disposable phase3 test database");
const vault=new Vault(randomBytes(32)),store=new Store(process.env.DATABASE_URL,vault);
const owner={subject:"db-check-"+randomUUID(),app:"owner",owner:true};
try {
  const submit=(id:string)=>store.transaction(owner.subject,s=>new PsychMap(s,vault).submit(owner,{
    statement:"Synthetic preference "+id,source_excerpt:"Synthetic preference "+id,observation_type:"stated_preference",domain:"preferences",external_source_id:id
  },"test"));
  const receipts=await Promise.all(Array.from({length:8},()=>submit("same")));
  assert.equal(new Set(receipts.map(r=>r.id)).size,1);
  await assert.rejects(store.transaction(owner.subject,s=>{s.sources=[];throw new Error("rollback");}));
  await store.transaction(owner.subject,s=>{
    assert.equal(s.sources.length,1);assert.equal(s.observations.length,1);
    assert.equal(s.observations[0].sourceId,s.sources[0].id);
  });
  const other=await store.transaction(owner.subject+"-other",s=>s.sources.length);
  assert.equal(other,0);
  console.log("Database concurrency, rollback, foreign-key and subject isolation checks passed");
} finally {await store.pool.end();}
