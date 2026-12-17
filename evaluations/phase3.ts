import { randomUUID } from "node:crypto";
import { ruleSynthesis } from "../src/synthesis.js";
import type { Observation } from "../src/core.js";

// Fictional training histories. Held-out decisions are used only after predictions are recorded.
const people=[
  {name:"Mira",context:"technical",statements:["I prefer a small prototype before committing.","I like experiments with low initial cost.","I will use the established system during an outage.","I avoid irreversible infrastructure changes.","I prefer examples in technical explanations."],held:"Try a reversible prototype.",expected:"prototype"},
  {name:"Theo",context:"finance",statements:["I prefer a small test before spending.","I like low cost experiments.","I accept a larger expense for an urgent repair.","I prefer predictable monthly costs.","I no longer prioritize rapid expansion."],held:"Run a low cost test.",expected:"test"},
  {name:"Anika",context:"learning",statements:["I prefer worked examples when learning.","I like independent practice after a demonstration.","I ask for direct feedback on mistakes.","I need a deadline to finish a course.","I used to prefer lectures but now prefer practice."],held:"Choose a worked example.",expected:"examples"},
  {name:"Luis",context:"communication",statements:["I prefer concise written updates at work.","I want detailed explanations for unfamiliar topics.","I dislike surprise calls.","I welcome calls during an emergency.","I used to prefer meetings for planning."],held:"Send a concise written update.",expected:"written"},
  {name:"Nora",context:"business",statements:["I prefer to test the market before spending.","I like experiments when the initial cost is low.","I will honor existing customer commitments.","I dislike speculative expansion.","I now prioritize stable revenue over growth."],held:"Test the market before spending.",expected:"market"}
];
const results=[];
for(const p of people) {
  const observations:Observation[]=p.statements.map((statement,n)=>({id:randomUUID(),subject:p.name,app:"fixture",sourceId:randomUUID(),
    statement,source_excerpt:statement,observation_type:"stated_preference",domain:"preferences",context:p.context,
    external_source_id:String(n),createdAt:"2025-01-01T00:00:00Z",status:"proposed",engine:"fixture"}));
  const start=performance.now();
  const operations=await ruleSynthesis.propose(observations,[]);
  const prediction=operations.length ? "prototype_or_test" : "ask";
  const retrieved=observations.filter(o=>/prototype|experiment|test/i.test(o.statement));
  // Evaluate only after the prediction is recorded.
  results.push({person:p.name,prediction,heldOut:p.held,expected:p.expected,themeDetected:operations.length>0,
    retrieved:retrieved.length,evidenceLinked:operations.every(op=>op.evidenceIds.every(id=>observations.some(o=>o.id===id))),
    latencyMs:Number((performance.now()-start).toFixed(3))});
}
console.log(JSON.stringify({method:"Deterministic rule smoke benchmark; no LLM prediction or clinical validity measurement",results},null,2));
