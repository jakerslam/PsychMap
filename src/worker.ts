import { randomUUID } from "node:crypto";
import { Denied, PsychMap, type Job, type Identity, type Vault } from "./core.js";
import { Store } from "./store.js";
import { validateExtraction, type Extractor } from "./intelligence.js";

const active=(j:Job)=>["queued","retrying","claimed","processing"].includes(j.status);
export async function workOnce(store:Store,vault:Vault,extractor:Extractor) {
  const candidates=await store.pool.query("SELECT subject_id,id FROM pm_jobs WHERE status IN ('queued','retrying','claimed','processing') AND available_at<=now() ORDER BY available_at LIMIT 20");
  for (const row of candidates.rows) {
    const subject=String(row.subject_id), lease=randomUUID();
    const claim=await store.transaction(subject,s=>{
      const j=s.jobs?.find(j=>j.id===row.id);
      if (!j || !active(j) || (j.leaseUntil ?? 0)>Date.now()) return null;
      if (j.attempts>=3) {j.status="failed";return null;}
      j.status="claimed";j.lease=lease;j.leaseUntil=Date.now()+60000;j.attempts++;
      return {...j};
    });
    if (!claim) continue;
    const identity:Identity={subject,app:claim.app,owner:claim.app==="owner"};
    try {
      const input=await store.transaction(subject,s=>{
        const j=s.jobs?.find(j=>j.id===claim.id && j.lease===lease);
        if (!j || j.status!=="claimed") throw new Error("Lease lost");
        const input=new PsychMap(s,vault).prepareJob(identity,j,extractor.external);
        j.status="processing";return input;
      });
      const output=validateExtraction(input,await extractor.extract(input));
      await store.transaction(subject,async s=>{
        const j=s.jobs?.find(j=>j.id===claim.id && j.lease===lease);
        if (!j || j.status!=="processing" || (j.leaseUntil ?? 0)<Date.now()) return;
        const map=new PsychMap(s,vault);
        map.prepareJob(identity,j,extractor.external);
        await map.processSource(identity,j.sourceId,j.purpose,{...extractor,extract:async()=>output});
        j.status="applied";delete j.lease;delete j.leaseUntil;
      });
    } catch(error) {
      await store.transaction(subject,s=>{
        const j=s.jobs?.find(j=>j.id===claim.id && j.lease===lease);
        if (!j || !active(j)) return;
        j.status=error instanceof Denied?"permission_revoked":j.attempts>=3?"failed":"retrying";
        j.error=error instanceof Denied?"Authorization revoked":"Processing failed";
        j.leaseUntil=Date.now()+5000*j.attempts; delete j.lease;
      });
    }
    return true;
  }
  return false;
}
