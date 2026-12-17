import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";

export const domains = ["identity","values","motivations","goals","preferences","personality","cognition","decision_making","behavior","communication","beliefs","social_relationships","experiences","competencies","environment","current_state","uncertainty"] as const;
export const domain = z.enum(domains);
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
export type Source = { id: string; subject: string; app: string; hash: string; encrypted: string; externalId: string; createdAt: string; version: 1 };
export type Audit = { id: string; subject: string; app: string; operation: string; allowed: boolean; at: string };
export type State = { grants: Grant[]; sources: Source[]; observations: Observation[]; audit: Audit[] };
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

