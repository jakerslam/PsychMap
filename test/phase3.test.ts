import {describe,it,expect} from "vitest";
import {PsychMap,Vault,emptyState} from "../src/core.js";
import {ruleSynthesis,validateOperations} from "../src/synthesis.js";
const owner={subject:"fiction",app:"owner",owner:true};
const agent={subject:"fiction",app:"writer"};
const query={purpose:"coding",domains:["preferences"]};
function setup(){
  const map=new PsychMap(emptyState(),new Vault(Buffer.alloc(32,3)));
  map.grant(owner,{app:"writer",capabilities:["read_domain","read_observations","request_analysis","submit_observations"],domains:["preferences"],purposes:["coding"],expiresAt:new Date(Date.now()+600000).toISOString()});
  return map;
}
function submit(map:PsychMap,statement:string,id:string) {
  return map.submit(owner,{statement,source_excerpt:statement,observation_type:"stated_preference",domain:"preferences",external_source_id:id},"coding");
}
describe("phase 3 evidence boundaries",()=>{
  it("synthesizes multiple observations and withholds a derived construct after restriction",async()=>{
    const m=setup(),a=submit(m,"I prefer a small prototype before committing.","a");
    submit(m,"I like experiments with low initial cost.","b");
    const input=m.synthesisInput(owner,query.domains,query.purpose);
    const ops=await ruleSynthesis.propose(input.observations,input.constructs);
    expect(ops).toHaveLength(1);
    m.applySynthesis(owner,query.domains,query.purpose,ops,ruleSynthesis,input.observations.map(o=>o.id));
    expect(m.modelContext(agent,query)).toHaveLength(1);
    m.restrictSource(owner,a.sourceId,"highly_sensitive",undefined,true);
    expect(m.modelContext(agent,query)).toHaveLength(0);
    expect(m.context(agent,query)).toHaveLength(1);
    m.deleteSource(owner,a.sourceId);
    expect(m.modelContext(owner,query)).toHaveLength(0);
  });
  it("rejects cross-subject references and source restrictions in processing",()=>{
    const m=setup(),a=submit(m,"A synthetic statement","a");
    const input=m.synthesisInput(owner,query.domains,query.purpose);
    expect(()=>validateOperations([{operation:"create_construct",domain:"preferences",description:"Unsupported",evidenceIds:["00000000-0000-4000-8000-000000000000"],reason:"test"}],"fiction",input.observations,input.constructs)).toThrow();
    m.restrictSource(owner,a.sourceId,"highly_sensitive",[],false);
    expect(m.synthesisInput(agent,query.domains,query.purpose).observations).toHaveLength(0);
  });
  it("does not restore rejected constructs on reprocessing",async()=>{
    const m=setup(),a=submit(m,"I prefer small prototypes","a");
    await m.organize(owner,[a.id],"coding");
    const c=m.state.constructs![0];
    m.reviewConstruct(owner,c.id,"rejected",c.description,"Too broad");
    await m.reprocess(owner,[a.id],"coding");
    expect(m.state.constructs).toHaveLength(1);
    expect(m.modelContext(owner,query)).toHaveLength(0);
  });
  it("deduplicates queued jobs and denies processing after revocation",()=>{
    const m=setup();
    m.grant(owner,{app:"writer",capabilities:["submit_sources"],domains:["preferences"],purposes:["coding"],expiresAt:new Date(Date.now()+600000).toISOString()});
    const r=m.submitSource(agent,{externalId:"chat",domain:"preferences",messages:[{id:"1",role:"human",content:"I like tests."}]},"coding");
    const j=m.enqueue(agent,r.sourceId,"coding");
    expect(m.enqueue(agent,r.sourceId,"coding")).toEqual(j);
    m.revoke(owner,m.state.grants[0].id);
    expect(()=>m.prepareJob(agent,m.state.jobs![0],false)).toThrow();
  });
});
