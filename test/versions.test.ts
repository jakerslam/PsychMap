import {describe,it,expect} from "vitest";
import {PsychMap,Vault,emptyState} from "../src/core.js";
const owner={subject:"fiction",app:"owner",owner:true};
const domains=["preferences"], purpose="coding";
function setup(){return new PsychMap(emptyState(),new Vault(Buffer.alloc(32,5)));}
async function add(m:PsychMap,id:string){
  const r=m.submit(owner,{statement:"Preference "+id,source_excerpt:"Preference "+id,observation_type:"stated_preference",domain:"preferences",external_source_id:id},purpose);
  await m.organize(owner,[r.id],purpose);
  return r;
}
describe("reviewed reconciliation and versions",()=>{
  it("merges without losing originals, preserves dependencies and compares snapshots",async()=>{
    const m=setup();await add(m,"a");await add(m,"b");
    const [a,b]=m.state.constructs!;
    const before=m.createVersion(owner,"before");
    m.activateVersion(owner,before.id);
    const p=m.proposeReconciliation(owner,{kind:"merge",constructIds:[a.id,b.id],description:"Contextual preference",reason:"Related evidence"},purpose);
    expect(m.state.constructs).toHaveLength(2);
    m.reviewReconciliation(owner,p.id,true);
    const merged=m.state.constructs![2];
    expect(merged.evidenceIds).toHaveLength(2);
    expect(merged.parentConstructIds).toEqual([a.id,b.id]);
    expect(m.modelContext(owner,{domains,purpose})).toHaveLength(0);
    const after=m.createVersion(owner,"after");
    expect(m.compareVersions(owner,before.id,after.id)).toMatchObject({added:[merged.id],removed:[a.id,b.id]});
    m.activateVersion(owner,after.id);
    expect(m.modelContext(owner,{domains,purpose})).toHaveLength(1);
  });
  it("splits with explicit review and refuses stale or deleted snapshots",async()=>{
    const m=setup();const a=await add(m,"a"),b=await add(m,"b");
    const [first]=m.state.constructs!;
    const v=m.createVersion(owner,"before");
    const p=m.proposeReconciliation(owner,{kind:"split",constructId:first.id,
      parts:[{description:"Context A",evidenceIds:[a.id]},{description:"Context B",evidenceIds:[a.id]}],reason:"Separate situations"},purpose);
    m.reviewReconciliation(owner,p.id,true);
    expect(m.state.constructs).toHaveLength(4);
    expect(()=>m.activateVersion(owner,v.id)).toThrow();
    const next=m.createVersion(owner,"after");
    m.deleteSource(owner,a.sourceId);
    expect(()=>m.activateVersion(owner,next.id)).toThrow();
    expect(m.state.observations).toHaveLength(1);
    expect(m.state.observations[0].id).toBe(b.id);
  });
  it("rejects stale reconciliation plans",async()=>{
    const m=setup();await add(m,"a");const c=m.state.constructs![0];
    const p=m.proposeReconciliation(owner,{kind:"qualify",constructId:c.id,description:"Qualified",conditions:["At work"],reason:"Context"},purpose);
    m.reviewConstruct(owner,c.id,"confirmed","Corrected","Human review");
    expect(()=>m.reviewReconciliation(owner,p.id,true)).toThrow();
  });
});
