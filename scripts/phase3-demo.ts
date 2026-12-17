import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {PsychMap,Vault,emptyState} from "../src/core.js";
import {ruleSynthesis} from "../src/synthesis.js";
// In-memory demonstration. Run the separate MCP and database smoke tests for transport and persistence.
const map=new PsychMap(emptyState(),new Vault(randomBytes(32)));
const owner={subject:"fictional-nora",app:"owner",owner:true};
const proxy={subject:owner.subject,app:"proxy"}, writer={subject:owner.subject,app:"writer"}, limited={subject:owner.subject,app:"limited"};
const purpose="software",domains=["preferences"];
const grant=(app:string,capabilities:string[],ds=domains)=>map.grant(owner,{app,capabilities,domains:ds,purposes:[purpose],expiresAt:new Date(Date.now()+3600000).toISOString()});
grant("proxy",["read_domain"]);
const writerGrant=grant("writer",["submit_sources","submit_observations","request_analysis","propose_corrections"]);
grant("limited",["read_domain"],["communication"]);
const statements=[
  "I prefer a small prototype before committing to an architecture.",
  "I enjoy experiments when the initial cost is low and changes are reversible.",
  "I prefer concise explanations with assumptions listed.",
  "I test market demand before spending thousands.",
  "I prefer worked examples when learning unfamiliar tools.",
  "During an outage I use the established system immediately.",
  "I now prioritize maintenance this month.",
  "Correction: low-cost experiments are welcome, but urgent repairs cannot wait."
];
const sourceIds:string[]=[];
for(const [n,statement] of statements.entries()){
  const source=map.submitSource(writer,{externalId:"chat-"+n,domain:"preferences",messages:[
    {id:"human",role:"human",content:statement},{id:"agent",role:"assistant",content:"You always avoid risk."}
  ]},purpose);
  sourceIds.push(source.sourceId);
  await map.processSource(writer,source.sourceId,purpose);
}
const synth=map.synthesisInput(owner,domains,purpose);
const operations=await ruleSynthesis.propose(synth.observations,synth.constructs);
map.applySynthesis(owner,domains,purpose,operations,ruleSynthesis,synth.observations.map(o=>o.id));
const cs=map.state.constructs!;
const selected=cs.find(c=>c.description.startsWith("May prefer bounded"))!;
assert(selected);
map.submitHypothesis(owner,{domain:"preferences",statement:"Cost and reversibility may matter more than risk in general.",
  explanation:"Several fictional statements qualify experimentation.",alternatives:["Urgency may dominate cost."],evidenceIds:selected.evidenceIds},purpose);
assert(map.exploration(owner,domains,purpose).length>0);
map.reviewConstruct(owner,selected.id,"confirmed","Prefers inexpensive reversible experiments except during urgent repairs.","Fictional correction");
const retrieve=()=>map.modelContext(proxy,{domains,purpose,max_items:5});
const initial=retrieve();
const reply="I would start with a reversible prototype.";
const feedback=map.submitCorrection(writer,{statement:"For an outage, use the existing system immediately.",
  source_excerpt:"Use the existing system immediately.",domain:"preferences",external_source_id:"feedback-1"},purpose);
await map.organizeSubmission(writer,feedback.id,purpose);
const other=cs.find(c=>c.id!==selected.id && !c.supersededBy?.length)!;
const relation={operation:"relate",domain:"preferences",description:"Urgency may qualify experimentation.",
  evidenceIds:[feedback.id],targetId:selected.id,relatedId:other.id,relationship:"qualifies",reason:"Urgent situations differ."};
const all=map.synthesisInput(owner,domains,purpose);
map.applySynthesis(owner,domains,purpose,[relation],ruleSynthesis,all.observations.map(o=>o.id));
assert.throws(()=>map.modelContext(limited,{domains,purpose}));
map.revoke(owner,writerGrant.id);
assert.throws(()=>map.submitCorrection(writer,{statement:"x",source_excerpt:"x",domain:"preferences",external_source_id:"revoked"},purpose));
const before=map.createVersion(owner,"Reviewed");
map.activateVersion(owner,before.id);
await map.reprocess(owner,selected.evidenceIds,purpose);
const sources=map.listSources(owner).filter(s=>s.category==="agent_submission");
assert(sources.length>0);
const impact=map.deletionImpact(owner,sourceIds[0]);
map.deleteSource(owner,sourceIds[0]);
assert.throws(()=>map.activateVersion(owner,before.id));
const updated=map.createVersion(owner,"After deletion");
map.activateVersion(owner,updated.id);
const exported=map.exportModel(owner,{domains,purpose});
console.log(JSON.stringify({mode:"in-memory synthetic mock",initialContextItems:initial.length,mockProxyReply:reply,
  feedbackReceipt:feedback.id,relationships:map.state.relationships?.length ?? 0,
  deletedImpact:impact,exportItems:exported.items.length,
  transportValidation:"Run scripts/mcp-smoke.ts against a disposable PostgreSQL database"},null,2));
