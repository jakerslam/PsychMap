import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { sourceInput, validateExtraction, mockExtractor, type Extractor } from "./intelligence.js";
import { applyProposals, mockOrganizer, type Construct, type Run } from "./modeling.js";

import { domain } from "./domains.js";
export { domain, domains } from "./domains.js";
export const capability = z.enum(["read_profile","read_domain","read_observations","read_excerpts","read_sources","submit_observations","submit_sources","propose_hypotheses","propose_corrections","request_analysis","export"]);
export const observationInput = z.object({
  statement: z.string().min(1).max(4000), source_excerpt: z.string().min(1).max(4000),
  observation_type: z.enum(["explicit_self_report","directly_recorded_choice","human_correction","stated_preference","reported_experience","documented_action","assessment_result","professional_observation","ai_generated_inference","third_party_report"]),
  domain, context: z.string().max(500).default(""), external_source_id: z.string().min(1).max(250)
}).strict();
export const contextInput = z.object({ purpose: z.string().min(1).max(300), domains: z.array(domain).min(1), query: z.string().max(2000).default(""), max_items: z.number().int().min(1).max(50).default(12) }).strict();
export const grantInput = z.object({
  app: z.string().min(1), capabilities: z.array(capability).min(1), domains: z.array(domain).min(1),
  purposes: z.array(z.string().min(1)).min(1), expiresAt: z.string().datetime(),
}).strict();
export type Identity = { subject: string; app: string; owner?: boolean };
export type Grant = z.infer<typeof grantInput> & { id: string; subject: string; revoked: boolean };
export type Observation = z.infer<typeof observationInput> & { id: string; subject: string; app: string; sourceId: string; createdAt: string; status: "proposed" | "confirmed" | "rejected"; engine: string };
export type Source = { id: string; subject: string; app: string; hash: string; encrypted: string; externalId: string; createdAt: string; version: 1; kind?: "conversation"; processing?: "queued" | "applied" | "failed"; runId?: string };
export type Audit = { id: string; subject: string; app: string; operation: string; allowed: boolean; at: string };
export type State = { grants: Grant[]; sources: Source[]; observations: Observation[]; audit: Audit[]; constructs?: Construct[]; runs?: Run[] };
export const emptyState = (): State => ({ grants: [], sources: [], observations: [], audit: [] });
export class Denied extends Error { statusCode = 403; }
export class Conflict extends Error { statusCode = 409; }
export class Vault {
  constructor(private key: Buffer) { if (key.length !== 32) throw new Error("A 32-byte vault key is required"); }
  seal(text: string, subject: string) {
    const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", this.key, iv);
    cipher.setAAD(Buffer.from(subject));
    const ciphertext = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64");
  }
  open(value: string, subject: string) {
    const bytes = Buffer.from(value, "base64"), cipher = createDecipheriv("aes-256-gcm", this.key, bytes.subarray(0,12));
    cipher.setAAD(Buffer.from(subject)); cipher.setAuthTag(bytes.subarray(12,28));
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
  }
}
export class PsychMap {
  constructor(public state: State, private vault: Vault) {}
  private audit(i: Identity, operation: string, allowed: boolean) {
    this.state.audit.push({ id: randomUUID(), subject: i.subject, app: i.app, operation, allowed, at: new Date().toISOString() });
  }
  private deny(i: Identity, op: string): never { this.audit(i, op, false); throw new Denied("Access denied"); }
  private allowed(i: Identity, cap: z.infer<typeof capability>, domains: string[], purpose: string) {
    if (i.owner) return true;
    return this.state.grants.some(g => g.subject === i.subject && g.app === i.app && !g.revoked &&
      Date.parse(g.expiresAt) > Date.now() && g.capabilities.includes(cap) &&
      domains.every(d => g.domains.includes(d as typeof g.domains[number])) && g.purposes.includes(purpose));
  }
  authorize(i: Identity, cap: z.infer<typeof capability>, ds: string[], purpose: string) {
    if (!this.allowed(i, cap, ds, purpose)) this.deny(i, cap);
    this.audit(i, cap, true);
  }
  grant(i: Identity, input: unknown) {
    if (!i.owner) this.deny(i, "grant");
    const data = grantInput.parse(input);
    if (Date.parse(data.expiresAt) <= Date.now()) throw new Error("Grant must expire in the future");
    const g = { ...data, id: randomUUID(), subject: i.subject, revoked: false };
    this.state.grants.push(g); this.audit(i, "grant", true); return g;
  }
  revoke(i: Identity, id: string) {
    if (!i.owner) this.deny(i, "revoke");
    const g = this.state.grants.find(g => g.id === id && g.subject === i.subject);
    if (!g) throw new Denied("Grant not found");
    g.revoked = true; this.audit(i, "revoke", true);
  }
  submit(i: Identity, input: unknown, purpose: string) {
    const data = observationInput.parse(input);
    this.authorize(i, "submit_observations", [data.domain], purpose);
    // An external application cannot attest that the human explicitly said something.
    if (!i.owner && data.observation_type === "human_correction") this.deny(i, "human_correction");
    const text = JSON.stringify(data), hash = createHash("sha256").update(text).digest("hex");
    const existing = this.state.sources.find(s => s.subject === i.subject && s.app === i.app && s.externalId === data.external_source_id);
    if (existing) {
      if (existing.hash !== hash) throw new Conflict("Source ID reused with different content");
      return { id: this.state.observations.find(o => o.sourceId === existing.id)!.id, sourceId: existing.id, duplicate: true };
    }
    const source: Source = { id: randomUUID(), subject: i.subject, app: i.app, hash, encrypted: this.vault.seal(text, i.subject), externalId: data.external_source_id, createdAt: new Date().toISOString(), version: 1 };
    this.state.sources.push(source);
    const observation: Observation = { ...data, id: randomUUID(), subject: i.subject, app: i.app, sourceId: source.id, createdAt: source.createdAt, status: "proposed", engine: "direct-submission-v1" };
    this.state.observations.push(observation);
    return { id: observation.id, sourceId: source.id, duplicate: false };
  }
  submitSource(i: Identity, input: unknown, purpose: string) {
    const data = sourceInput.parse(input);
    this.authorize(i, "submit_sources", [data.domain], purpose);
    const text = JSON.stringify(data), hash = createHash("sha256").update(text).digest("hex");
    const existing = this.state.sources.find(s => s.subject === i.subject && s.app === i.app && s.externalId === data.externalId);
    if (existing) {
      if (existing.hash !== hash || existing.kind !== "conversation") throw new Conflict("Source ID reused with different content");
      return { sourceId: existing.id, processing: existing.processing };
    }
    const source: Source = { id:randomUUID(), subject:i.subject, app:i.app, hash, encrypted:this.vault.seal(text,i.subject),
      externalId:data.externalId, createdAt:new Date().toISOString(), version:1, kind:"conversation", processing:"queued" };
    this.state.sources.push(source);
    return { sourceId:source.id, processing:source.processing };
  }
  async processSource(i: Identity, id: string, purpose: string, extractor: Extractor = mockExtractor) {
    const source = this.state.sources.find(s => s.id === id && s.subject === i.subject && s.kind === "conversation");
    if (!source) this.deny(i, "process_source");
    const data = sourceInput.parse(JSON.parse(this.vault.open(source.encrypted, i.subject)));
    this.authorize(i, "request_analysis", [data.domain], purpose);
    if (extractor.external && !i.owner) this.deny(i, "external_inference");
    if (source.processing === "applied") return { sourceId:id, runId:source.runId, processing:source.processing };
    const extracted = validateExtraction(data, await extractor.extract(data));
    const observations: Observation[] = extracted.map((e) => ({
      statement:e.statement, source_excerpt:e.excerpt, observation_type:e.type, domain:e.domain,
      context:"message:" + e.messageId, external_source_id:data.externalId, id:randomUUID(),
      subject:i.subject, app:source.app, sourceId:id, createdAt:source.createdAt, status:"proposed", engine:extractor.id + ":" + extractor.version
    }));
    const proposals = await mockOrganizer.propose(observations);
    const result = applyProposals(i.subject, observations, proposals, mockOrganizer, this.state.constructs ?? []);
    this.state.observations.push(...observations);
    (this.state.constructs ??= []).push(...result.added);
    (this.state.runs ??= []).push(result.run);
    source.processing = "applied"; source.runId = result.run.id;
    this.audit(i, "process_source", true);
    return { sourceId:id, runId:result.run.id, processing:source.processing, observationIds:observations.map(o=>o.id) };
  }
  async organizeSubmission(i: Identity, id: string, purpose: string) {
    // Internal deterministic processing of the just-submitted record; no read permission is conferred.
    const observation = this.state.observations.find(o=>o.id === id && o.subject === i.subject && o.app === i.app);
    if (!observation) this.deny(i, "organize_submission");
    if (!this.allowed(i, "request_analysis", [observation.domain], purpose)) return {id:undefined};
    this.authorize(i, "request_analysis", [observation.domain], purpose);
    const proposals = await mockOrganizer.propose([observation]);
    const existing = (this.state.runs ?? []).find(r=>r.subject===i.subject && r.observationIds.length===1 && r.observationIds[0]===id);
    if (existing) return {id:existing.id};
    const result = applyProposals(i.subject, [observation], proposals, mockOrganizer, this.state.constructs ?? []);
    (this.state.constructs ??= []).push(...result.added);
    (this.state.runs ??= []).push(result.run);
    return { id:result.run.id };
  }

  async organize(i: Identity, ids: string[], purpose: string) {
    this.authorize(i, "request_analysis", [], purpose);
    const observations = this.state.observations.filter(o => o.subject === i.subject && ids.includes(o.id));
    if (observations.length !== new Set(ids).size || !observations.length) this.deny(i, "organize");
    for (const o of observations) this.authorize(i, "read_observations", [o.domain], purpose);
    const proposals = await mockOrganizer.propose(observations);
    const result = applyProposals(i.subject, observations, proposals, mockOrganizer, this.state.constructs ?? []);
    (this.state.constructs ??= []).push(...result.added);
    (this.state.runs ??= []).push(result.run);
    return result.run;
  }
  constructs(i: Identity, domains: string[], purpose: string) {
    this.authorize(i, "read_domain", domains, purpose);
    const visible = (this.state.constructs ?? []).filter(c => c.subject === i.subject && domains.includes(c.domain) &&
      c.evidenceIds.every(id => this.state.observations.some(o => o.id === id && o.subject === i.subject && domains.includes(o.domain) && o.status !== "rejected")));
    const ids=new Set(visible.map(c=>c.id));
    return visible.map(c=>({...c,possibleConflicts:c.possibleConflicts?.filter(id=>ids.has(id))}));
  }

  async reprocess(i: Identity, ids: string[], purpose: string) {
    if (!i.owner) this.deny(i, "reprocess");
    this.authorize(i, "request_analysis", [], purpose);
    const observations = this.state.observations.filter(o=>o.subject===i.subject && ids.includes(o.id) && o.status!=="rejected");
    if (observations.length !== new Set(ids).size || !observations.length) this.deny(i, "reprocess");
    const previous = this.state.constructs ?? [];
    const proposals = await mockOrganizer.propose(observations);
    const eligible = proposals.filter(p=>!previous.some(c=>c.subject===i.subject && c.status!=="proposed" && c.evidenceIds.some(id=>p.evidenceIds.includes(id))));
    const result = applyProposals(i.subject, observations, eligible, mockOrganizer, previous);
    (this.state.constructs ??= []).push(...result.added);
    (this.state.runs ??= []).push(result.run);
    return {run:result.run, added:result.added.map(c=>c.id)};
  }
  inspectSource(i: Identity, id: string) {
    if (!i.owner) this.deny(i,"inspect_source");
    const source=this.state.sources.find(s=>s.id===id && s.subject===i.subject);
    if (!source) this.deny(i,"inspect_source");
    this.audit(i,"inspect_source",true);
    return {id:source.id,app:source.app,createdAt:source.createdAt,kind:source.kind,
      content:JSON.parse(this.vault.open(source.encrypted,i.subject))};
  }
  listGrants(i: Identity) {
    if (!i.owner) this.deny(i,"list_grants");
    this.audit(i,"list_grants",true);
    return this.state.grants.filter(g=>g.subject===i.subject);
  }
  exportModel(i: Identity, input: unknown) {
    const q=contextInput.parse(input);
    this.authorize(i,"export",q.domains,q.purpose);
    const items=this.modelContext(i,q);
    return {schemaVersion:1,framework:"psychmap-starter@1.0",generatedAt:new Date().toISOString(),items};
  }
  submissionStatus(i: Identity, id: string) {
    const source=this.state.sources.find(s=>s.id===id && s.subject===i.subject && (i.owner || s.app===i.app));
    if (!source) this.deny(i,"submission_status");
    this.audit(i,"submission_status",true);
    return {sourceId:id,processing:source.processing ?? "applied",runId:source.runId};
  }
  modelContext(i: Identity, input: unknown) {
    const q = contextInput.parse(input);
    this.authorize(i, "read_domain", q.domains, q.purpose);
    const terms = q.query.toLowerCase().split(/\W+/).filter(t=>t.length>3);
    return (this.state.constructs ?? []).filter(c=>c.subject===i.subject && q.domains.includes(c.domain) && c.status!=="rejected" &&
      c.evidenceIds.every(id=>this.state.observations.some(o=>o.id===id && o.subject===i.subject && q.domains.includes(o.domain) && o.status!=="rejected")))
      .map(c=>({c,score:terms.filter(t=>(c.name+" "+c.description+" "+c.contexts.join(" ")).toLowerCase().includes(t)).length}))
      .filter(x=>!terms.length || x.score>0).sort((a,b)=>b.score-a.score).slice(0,q.max_items)
      .map(({c})=>({id:c.id,statement:c.description,domain:c.domain,status:c.status,uncertainty:c.confidence,
        contexts:c.contexts,framework:c.frameworkVersion,evidenceIds:c.evidenceIds}));
  }
  deleteSource(i: Identity, id: string) {
    if (!i.owner) this.deny(i, "delete_source");
    const source = this.state.sources.find(s=>s.id===id && s.subject===i.subject);
    if (!source) this.deny(i, "delete_source");
    const ids = new Set(this.state.observations.filter(o=>o.sourceId===id && o.subject===i.subject).map(o=>o.id));
    const affected = new Set((this.state.constructs ?? []).filter(c=>c.subject===i.subject && (c.evidenceIds.some(x=>ids.has(x)) || c.revisions?.some(r=>r.correctionSourceId===id))).map(c=>c.id));
    this.state.sources = this.state.sources.filter(s=>s.id!==id);
    this.state.observations = this.state.observations.filter(o=>!ids.has(o.id));
    this.state.constructs = (this.state.constructs ?? []).filter(c=>!affected.has(c.id));
    for (const c of this.state.constructs) if (c.possibleConflicts) c.possibleConflicts=c.possibleConflicts.filter(id=>!affected.has(id));
    for (const c of this.state.constructs) if (c.possibleConflicts) c.possibleConflicts=c.possibleConflicts.filter(x=>!affected.has(x));
    this.state.runs = (this.state.runs ?? []).filter(r=>r.subject!==i.subject || (!r.observationIds.some(x=>ids.has(x)) && !r.constructIds.some(x=>affected.has(x))));
    this.audit(i,"delete_source",true);
    return {observations:ids.size, constructs:affected.size};
  }
  inspectEvidence(i: Identity, ids: string[]) {
    if (!i.owner) this.deny(i, "inspect_evidence");
    this.audit(i, "inspect_evidence", true);
    return this.state.observations.filter(o=>o.subject === i.subject && ids.includes(o.id));
  }
  reviewConstruct(i: Identity, id: string, decision: "confirmed" | "rejected" | "proposed", description: string, reason: string) {
    if (!i.owner) this.deny(i, "review_construct");
    const c = this.state.constructs?.find(c=>c.id===id && c.subject===i.subject);
    if (!c) this.deny(i, "review_construct");
    const at = new Date().toISOString();
    const text = JSON.stringify({constructId:id, previous:c.description, description, decision, reason});
    const source: Source = { id:randomUUID(), subject:i.subject, app:i.app, hash:createHash("sha256").update(text).digest("hex"),
      encrypted:this.vault.seal(text,i.subject), externalId:randomUUID(), createdAt:at, version:1 };
    this.state.sources.push(source);
    (c.revisions ??= []).push({description:c.description,status:c.status,at,correctionSourceId:source.id});
    c.description = description; c.status = decision;
    this.audit(i, "review_construct", true);
    return c;
  }
  review(i: Identity, id: string, decision: "confirmed" | "rejected", reason: string) {
    if (!i.owner) this.deny(i, "review");
    const observation = this.state.observations.find(o => o.id === id && o.subject === i.subject);
    if (!observation) this.deny(i, "review");
    const content = JSON.stringify({ observationId: id, decision, reason });
    const source: Source = { id: randomUUID(), subject: i.subject, app: i.app,
      hash: createHash("sha256").update(content).digest("hex"), encrypted: this.vault.seal(content, i.subject),
      externalId: randomUUID(), createdAt: new Date().toISOString(), version: 1 };
    this.state.sources.push(source);
    observation.status = decision;
    this.audit(i, "review", true);
    return { observationId: id, correctionSourceId: source.id, status: decision };
  }
  context(i: Identity, input: unknown) {
    const q = contextInput.parse(input);
    this.authorize(i, "read_observations", q.domains, q.purpose);
    const terms = q.query.toLowerCase().split(/\W+/).filter(w => w.length > 3);
    return this.state.observations.filter(o => o.subject === i.subject && q.domains.includes(o.domain) && o.status !== "rejected")
      .map(o => ({ o, score: terms.filter(t => (o.statement+" "+o.context).toLowerCase().includes(t)).length }))
      .filter(x => !terms.length || x.score > 0).sort((a,b) => b.score-a.score).slice(0,q.max_items)
      .map(({o}) => ({ id: o.id, statement: o.statement, domain: o.domain, context: o.context, status: o.status,
        attribution: o.observation_type === "ai_generated_inference" ? "inference" : o.app === "owner" ? "self-reported" : "agent-submitted, unverified", sourceId: o.sourceId }));
  }
}

