import type { Observation } from "./core.js";
import type { Operation } from "./synthesis.js";

// A conservative deterministic check. It cannot establish semantic entailment.
export function critique(operations:Operation[],observations:Observation[]) {
  const byId=new Map(observations.map(o=>[o.id,o]));
  const accepted:Operation[]=[],rejected:{operation:Operation;reason:string}[]=[];
  for (const op of operations) {
    let reason:string|undefined;
    const evidence=op.evidenceIds.map(id=>byId.get(id));
    if (evidence.some(o=>!o || o.status==="rejected")) reason="Unavailable evidence";
    else if (op.evidenceIds.some(id=>op.contradictoryIds.includes(id))) reason="Evidence has conflicting roles";
    else if (/\b(?:always|never|proves|causes|diagnosis|diagnosed|disorder)\b/i.test(op.description)) reason="Unqualified or clinical claim";
    else if (op.operation==="create_construct" && /\b(?:because|caused by|motivated by)\b/i.test(op.description)) reason="Unsupported causal explanation";
    else if (op.operation==="create_construct" && evidence.some(o=>o?.observation_type==="ai_generated_inference")) reason="AI inference requires separate review";
    if (reason) rejected.push({operation:op,reason});
    else accepted.push(op);
  }
  return {accepted,rejected};
}
