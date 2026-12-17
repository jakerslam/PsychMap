import { randomUUID } from "node:crypto";
import { z } from "zod";
import { domain } from "./domains.js";
import type { Observation } from "./core.js";

export const framework = { id: "psychmap-starter", version: "1.0", description: "Engineering taxonomy, not a validated psychometric instrument" };
export const proposalSchema = z.object({
  name: z.string().min(1).max(160), description: z.string().min(1).max(2000), domain,
  type: z.enum(["explicit_preference","inferred_preference","value","goal","belief","motivation","trait","behavioral_pattern","decision_principle","contextual_tendency","temporary_state"]),
  confidence: z.enum(["low","moderate","unknown"]), contexts: z.array(z.string().max(200)).max(10),
  evidenceIds: z.array(z.string().uuid()).min(1).max(20)
}).strict();
export type Proposal = z.infer<typeof proposalSchema>;
export type Construct = Proposal & { id: string; subject: string; framework: string; frameworkVersion: string; runId: string; status: "proposed" | "confirmed" | "rejected"; createdAt: string; possibleConflicts?: string[]; supersededBy?:string[]; dependencyIds?:string[]; sourceDependencyIds?:string[]; parentConstructIds?:string[]; validFrom?:string; links?: {observationId:string; relationship:"supports"|"contradicts"; runId:string}[]; revisions?: {description: string; status: "proposed" | "confirmed" | "rejected"; at: string; correctionSourceId: string}[] };
export type Run = { rejectedProposals?:{reason:string;operation:unknown}[]; processorVersions?:Record<string,string>; id: string; subject: string; engine: string; version: string; observationIds: string[]; constructIds: string[]; createdAt: string };
export interface Organizer { id: string; version: string; propose(observations: Observation[]): Promise<Proposal[]> }
export const mockOrganizer: Organizer = {
  id: "deterministic", version: "1",
  async propose(observations) {
    return observations.filter(o => o.status !== "rejected").map(o => ({
      name: o.statement.slice(0, 120), description: o.statement, domain: o.domain,
      type: o.observation_type === "stated_preference" ? "explicit_preference" : o.domain === "current_state" ? "temporary_state" : "inferred_preference",
      confidence: "unknown", contexts: o.context ? [o.context] : [], evidenceIds: [o.id]
    }));
  }
};

// Only validated evidence IDs from this subject and run may be linked.
export function applyProposals(subject: string, observations: Observation[], proposals: unknown, engine: Organizer, existing: Construct[]) {
  const parsed = z.array(proposalSchema).max(100).parse(proposals);
  const allowed = new Set(observations.filter(o => o.subject === subject && o.status !== "rejected").map(o => o.id));
  if (parsed.some(p => p.evidenceIds.some(id => !allowed.has(id) || !observations.some(o=>o.id===id && o.domain===p.domain)))) throw new Error("Invalid evidence reference");
  const run: Run = { id: randomUUID(), subject, engine: engine.id, version: engine.version, observationIds: [...allowed], constructIds: [], createdAt: new Date().toISOString() };
  const added: Construct[] = [];
  for (const p of parsed) {
    // Rejected interpretations and reviewed evidence must survive historical reprocessing.
    if (existing.some(c=>c.subject===subject && c.status==="rejected" &&
      (c.name.toLowerCase()===p.name.toLowerCase() || c.evidenceIds.some(id=>p.evidenceIds.includes(id))))) continue;
    const match = [...existing, ...added].find(c => c.subject === subject && c.domain === p.domain && c.type === p.type &&
      c.name.toLowerCase() === p.name.toLowerCase() && JSON.stringify(c.contexts) === JSON.stringify(p.contexts) && c.status !== "rejected" && !c.supersededBy?.length);
    if (match) {
      match.links ??= match.evidenceIds.map(observationId=>({observationId,relationship:"supports",runId:match.runId}));
      for (const observationId of p.evidenceIds) {
        if (!match.evidenceIds.includes(observationId)) {
          match.evidenceIds.push(observationId);
          match.links.push({observationId,relationship:"supports",runId:run.id});
        }
      }
      run.constructIds.push(match.id); continue;
    }
    const c: Construct = { ...p, id: randomUUID(), subject, framework: framework.id, frameworkVersion: framework.version, runId: run.id, status: "proposed", createdAt: run.createdAt, links:p.evidenceIds.map(observationId=>({observationId,relationship:"supports",runId:run.id})) };
    // Lexical warnings are review leads, not established contradictions.
    const words = (text:string) => new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);
    const negated = (text:string) => /\b(not|never|avoid|dislike|don't|doesn't)\b/i.test(text);
    const tokens=words(p.description);
    for (const other of [...existing,...added]) {
      if (other.subject!==subject || other.domain!==p.domain || other.status==="rejected" ||
          negated(other.description)===negated(p.description)) continue;
      const theirs=words(other.description);
      const shared=[...tokens].filter(w=>theirs.has(w)).length;
      if (shared>=2 && shared / Math.max(tokens.size,theirs.size)>=0.5) {
        (c.possibleConflicts ??= []).push(other.id);
        (other.possibleConflicts ??= []).push(c.id);
      }
    }
    added.push(c); run.constructIds.push(c.id);
  }
  return { run, added };
}
