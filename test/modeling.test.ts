import { describe, expect, it } from "vitest";
import { PsychMap, Vault, emptyState } from "../src/core.js";
import { mockExtractor, validateExtraction, sourceInput } from "../src/intelligence.js";
const owner={subject:"alice",app:"owner",owner:true};
const writer={subject:"alice",app:"coder"};
const reader={subject:"alice",app:"reader"};
const source={externalId:"chat-1",domain:"preferences",messages:[
  {id:"1",role:"human",content:"I prefer small prototypes for technical work."},
  {id:"2",role:"assistant",content:"You avoid all risk."}
]};
const query={purpose:"coding",domains:["preferences"]};
function setup(){
  const m=new PsychMap(emptyState(),new Vault(Buffer.alloc(32,9)));
  for(const [app,capabilities] of [["coder",["submit_observations","request_analysis"]],["reader",["read_domain"]]] as const)
    m.grant(owner,{app,capabilities,domains:["preferences"],purposes:["coding"],expiresAt:new Date(Date.now()+60000).toISOString()});
  return m;
}
describe("modeling pipeline",()=>{
  it("preserves originals and excludes assistant claims from extraction",async()=>{
    const m=setup(),r=m.submitSource(owner,source,"coding");
    const result=await m.processSource(owner,r.sourceId,"coding");
    expect(result.observationIds).toHaveLength(1);
    expect(m.state.sources[0].encrypted).not.toContain("small prototypes");
    expect(m.state.constructs).toHaveLength(1);
    expect((await m.processSource(owner,r.sourceId,"coding")).processing).toBe("applied");
    expect(m.state.observations).toHaveLength(1);
    expect(()=>validateExtraction(sourceInput.parse(source),[{messageId:"2",excerpt:"You avoid all risk.",statement:"Avoids risk",domain:"preferences",type:"explicit_self_report"}])).toThrow();
    expect(await mockExtractor.extract(sourceInput.parse(source))).toHaveLength(1);
  });
  it("updates scoped context after write without granting the writer read access",async()=>{
    const m=setup();
    const r=m.submit(writer,{statement:"Prefers tests",source_excerpt:"I prefer tests",observation_type:"stated_preference",domain:"preferences",external_source_id:"test-1"},"coding");
    await m.organizeSubmission(writer,r.id,"coding");
    await m.organizeSubmission(writer,r.id,"coding");
    expect(m.state.constructs).toHaveLength(1);
    expect(m.modelContext(reader,query)).toMatchObject([{statement:"Prefers tests",status:"proposed"}]);
    expect(()=>m.modelContext(writer,query)).toThrow();
    expect(()=>m.modelContext(reader,{...query,domains:["experiences"]})).toThrow();
    m.revoke(owner,m.state.grants.find(g=>g.app==="reader")!.id);
    expect(()=>m.modelContext(reader,query)).toThrow();
  });
  it("preserves correction on reprocessing and removes dependent output on deletion",async()=>{
    const m=setup(),r=m.submitSource(owner,source,"coding");
    await m.processSource(owner,r.sourceId,"coding");
    const c=m.state.constructs![0];
    m.reviewConstruct(owner,c.id,"confirmed","Prefers prototypes in technical work","Context matters");
    await m.reprocess(owner,c.evidenceIds,"coding");
    expect(m.state.constructs).toHaveLength(1);
    expect(c.revisions).toHaveLength(1);
    m.deleteSource(owner,r.sourceId);
    expect(m.modelContext(owner,query)).toHaveLength(0);
    expect(m.state.observations).toHaveLength(0);
  });
});
