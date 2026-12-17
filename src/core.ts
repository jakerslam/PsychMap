import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { sourceCategories, sourceInput, validateExtraction, mockExtractor, type Extractor } from "./intelligence.js";
import { classifyPersonalText } from "./sensitivity.js";
import { critique } from "./critic.js";
import { reconciliationSchema, fingerprint, planIds, type Plan, type ProfileVersion } from "./versions.js";
import { validateOperations, type Relationship, type Hypothesis, type Operation, type SynthesisProvider } from "./synthesis.js";
import { applyProposals, mockOrganizer, type Construct, type Run } from "./modeling.js";

import { domain } from "./domains.js";
export { domain, domains } from "./domains.js";
export const capability = z.enum(["read_profile","read_domain","read_observations","read_excerpts","read_sources","submit_observations","submit_sources","propose_hypotheses","propose_corrections","request_analysis","explore","export"]);
export const observationInput = z.object({
  statement: z.string().min(1).max(4000), source_excerpt: z.string().min(1).max(4000),
  observation_type: z.enum(["explicit_self_report","directly_recorded_choice","human_correction","stated_preference","reported_experience","documented_action","assessment_result","professional_observation","ai_generated_inference","third_party_report"]),
  domain, context: z.string().max(500).default(""), external_source_id: z.string().min(1).max(250)
}).strict();
export const contextInput = z.object({ purpose: z.string().min(1).max(300), domains: z.array(domain).min(1), query: z.string().max(2000).default(""), max_items: z.number().int().min(1).max(50).default(12) }).strict();
export const sensitivities=["ordinary","sensitive","highly_sensitive","restricted_professional","restricted_clinical"] as const;
export type Sensitivity=typeof sensitivities[number];
export const grantInput = z.object({
  maxSensitivity:z.enum(sensitivities).default("sensitive"), sourceCategories:z.array(z.enum(sourceCategories)).min(1).default([...sourceCategories]), app: z.string().min(1), capabilities: z.array(capability).min(1), domains: z.array(domain).min(1),
  purposes: z.array(z.string().min(1)).min(1), expiresAt: z.string().datetime(),
}).strict();
export type Identity = { subject: string; app: string; owner?: boolean };
export type Grant = z.infer<typeof grantInput> & { id: string; subject: string; revoked: boolean };
export type Observation = z.infer<typeof observationInput> & { id: string; subject: string; app: string; sourceId: string; createdAt: string; status: "proposed" | "confirmed" | "rejected"; engine: string; provenance?: {attribution:"imported_human"|"agent_reported"|"direct_owner_submission"|"ai_interpretation"; claimedType:string; messageId?:string; start?:number; end?:number; acquiredAt:string; extractionRun?:string; occurredAt?:string} };
export type Source = { id: string; subject: string; app: string; hash: string; encrypted: string; externalId: string; createdAt: string; version: 1; category?:typeof sourceCategories[number]; purpose?:string; sensitivity?:Sensitivity; restrictedApps?:string[]; processingAllowed?:boolean; domain?: z.infer<typeof domain>; kind?: "conversation"; processing?: "queued" | "applied" | "failed"; runId?: string };
export type Audit = { id: string; subject: string; app: string; operation: string; allowed: boolean; at: string };
export type Job = { id:string; subject:string; sourceId:string; app:string; purpose:string; status:"queued"|"claimed"|"processing"|"awaiting_review"|"applied"|"failed"|"retrying"|"cancelled"|"permission_revoked"; attempts:number; lease?:string; leaseUntil?:number; error?:string };
export type State = { plans?:Plan[]; versions?:ProfileVersion[]; relationships?: Relationship[]; hypotheses?: Hypothesis[]; jobs?: Job[]; grants: Grant[]; sources: Source[]; observations: Observation[]; audit: Audit[]; constructs?: Construct[]; runs?: Run[] };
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
  private sourceVisible(i:Identity,sourceId:string,purpose:string,processing=false,domainName?:string,cap: z.infer<typeof capability>="read_observations") {
    const source=this.state.sources.find(s=>s.id===sourceId && s.subject===i.subject);
    if (!source) return false;
    if (i.owner) return !processing || source.processingAllowed!==false;
    if (source.restrictedApps && !source.restrictedApps.includes(i.app)) return false;
    if (processing && source.processingAllowed===false) return false;
    const level=sensitivities.indexOf(source.sensitivity ?? "sensitive");
    return this.state.grants.some(g=>g.subject===i.subject && g.app===i.app && !g.revoked &&
      Date.parse(g.expiresAt)>Date.now() && g.purposes.includes(purpose) && g.capabilities.includes(cap) &&
      (g.sourceCategories ?? sourceCategories).includes(source.category ?? (source.kind==="conversation"?"conversation":"agent_submission")) &&
      !!domainName && g.domains.includes(domainName as typeof g.domains[number]) && sensitivities.indexOf(g.maxSensitivity ?? "sensitive")>=level);
  }
  private observationVisible(i:Identity,o:Observation,purpose:string) {
    return o.subject===i.subject && this.sourceVisible(i,o.sourceId,purpose,false,o.domain);
  }
  private constructVisible(i:Identity,c:Construct,purpose:string,domains:string[]) {
    const ids=new Set([...c.evidenceIds,...(c.dependencyIds ?? []),...(c.links ?? []).map(l=>l.observationId)]);
    const sourceIds=[...(c.sourceDependencyIds ?? []),...(c.revisions ?? []).map(r=>r.correctionSourceId)];
    return c.subject===i.subject && domains.includes(c.domain) &&
      sourceIds.every(id=>this.sourceVisible(i,id,purpose,false,c.domain,"read_domain")) && [...ids].every(id=>{
      const o=this.state.observations.find(o=>o.id===id);
      return !!o && domains.includes(o.domain) && o.status!=="rejected" && this.sourceVisible(i,o.sourceId,purpose,false,o.domain,"read_domain");
    });
  }
  private constructProcessable(i:Identity,c:Construct,purpose:string) {
    const obsIds=[...c.evidenceIds,...(c.dependencyIds ?? []),...(c.links ?? []).map(l=>l.observationId)];
    const sourceIds=[...(c.sourceDependencyIds ?? []),...(c.revisions ?? []).map(r=>r.correctionSourceId)];
    return obsIds.every(id=>{
      const o=this.state.observations.find(o=>o.id===id && o.subject===i.subject);
      return !!o && this.sourceVisible(i,o.sourceId,purpose,true,o.domain,"request_analysis");
    }) && sourceIds.every(id=>this.sourceVisible(i,id,purpose,true,c.domain,"request_analysis"));
  }
  restrictSource(i:Identity,id:string,level:Sensitivity,apps:string[]|undefined,processingAllowed:boolean) {
    if (!i.owner) this.deny(i,"restrict_source");
    const source=this.state.sources.find(s=>s.id===id && s.subject===i.subject);
    if (!source) this.deny(i,"restrict_source");
    if (sensitivities.indexOf(level)<sensitivities.indexOf(source.sensitivity ?? "sensitive")) throw new Error("Restrictions cannot be lowered");
    source.sensitivity=level;source.restrictedApps=apps;source.processingAllowed=processingAllowed;
    this.audit(i,"restrict_source",true);return {id,level};
  }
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
      if (existing.hash !== hash || existing.kind === "conversation") throw new Conflict("Source ID reused with different content");
      return { id: this.state.observations.find(o => o.sourceId === existing.id)!.id, sourceId: existing.id, duplicate: true };
    }
    const sensitivity=classifyPersonalText(data.statement+" "+data.source_excerpt+" "+data.context);
    const source: Source = { id: randomUUID(), subject: i.subject, app: i.app, sensitivity, hash, encrypted: this.vault.seal(text, i.subject), externalId: data.external_source_id, category:i.owner?"human_statement":"agent_submission", createdAt: new Date().toISOString(), version: 1 };
    this.state.sources.push(source);
    const observation: Observation = { ...data, id: randomUUID(), subject: i.subject, app: i.app, sourceId: source.id, createdAt: source.createdAt, status: "proposed", engine: "direct-submission-v1",
      provenance:{attribution:data.observation_type==="ai_generated_inference"?"ai_interpretation":i.owner?"direct_owner_submission":"agent_reported",claimedType:data.observation_type,acquiredAt:source.createdAt} };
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
    const sensitivity=classifyPersonalText(data.messages.map(m=>m.content).join(" "));
    const source: Source = { id:randomUUID(), subject:i.subject, app:i.app, sensitivity, hash, encrypted:this.vault.seal(text,i.subject),
      externalId:data.externalId, createdAt:new Date().toISOString(), version:1, purpose, category:i.owner?(data.category ?? "conversation"):"agent_submission", domain:data.domain, kind:"conversation", processing:"queued" };
    this.state.sources.push(source);
    return { sourceId:source.id, processing:source.processing };
  }
  enqueue(i:Identity,id:string,purpose:string) {
    const source=this.state.sources.find(s=>s.id===id && s.subject===i.subject && s.kind==="conversation");
    if (!source) this.deny(i,"enqueue");
    const d=source.domain;
    if (!d) this.deny(i,"source_domain_missing");
    this.authorize(i,"request_analysis",[d],purpose);
    const existing=(this.state.jobs ?? []).find(j=>j.sourceId===id && !["failed","cancelled","permission_revoked"].includes(j.status));
    if (existing) return {sourceId:id,jobId:existing.id,processing:existing.status};
    const job:Job={id:randomUUID(),subject:i.subject,sourceId:id,app:i.app,purpose,status:source.processing==="applied"?"applied":"queued",attempts:0};
    (this.state.jobs ??= []).push(job);
    return {sourceId:id,jobId:job.id,processing:job.status};
  }
  prepareJob(i:Identity,job:Job,external:boolean) {
    const source=this.state.sources.find(s=>s.id===job.sourceId && s.subject===i.subject && s.kind==="conversation");
    if (!source) this.deny(i,"prepare_job");
    const d=source.domain;
    if (!d) this.deny(i,"source_domain_missing");
    this.authorize(i,"request_analysis",[d],job.purpose);
    if (!this.sourceVisible(i,source.id,job.purpose,true,d,"request_analysis")) this.deny(i,"source_processing");
    if (external && !i.owner) this.deny(i,"external_inference");
    return sourceInput.parse(JSON.parse(this.vault.open(source.encrypted,i.subject)));
  }
  async processSource(i: Identity, id: string, purpose: string, extractor: Extractor = mockExtractor) {
    const source = this.state.sources.find(s => s.id === id && s.subject === i.subject && s.kind === "conversation");
    if (!source) this.deny(i, "process_source");
    if (!source.domain) this.deny(i,"source_domain_missing");
    this.authorize(i, "request_analysis", [source.domain], purpose);
    if (!this.sourceVisible(i,source.id,purpose,true,source.domain,"request_analysis")) this.deny(i,"source_processing");
    const data = sourceInput.parse(JSON.parse(this.vault.open(source.encrypted, i.subject)));
    if (extractor.external && !i.owner) this.deny(i, "external_inference");
    if (source.processing === "applied") return { sourceId:id, runId:source.runId, processing:source.processing };
    const extracted = validateExtraction(data, await extractor.extract(data));
    const observations: Observation[] = extracted.map((e) => ({
      statement:e.statement, source_excerpt:e.excerpt, observation_type:e.type, domain:e.domain,
      context:"message:" + e.messageId, external_source_id:data.externalId, id:randomUUID(),
      subject:i.subject, app:source.app, sourceId:id, createdAt:source.createdAt, status:"proposed", engine:extractor.id + ":" + extractor.version,
      provenance:{attribution:"imported_human",claimedType:e.type,messageId:e.messageId,
        start:data.messages.find(m=>m.id===e.messageId)!.content.indexOf(e.excerpt),
        end:data.messages.find(m=>m.id===e.messageId)!.content.indexOf(e.excerpt)+e.excerpt.length,
        acquiredAt:source.createdAt,occurredAt:data.messages.find(m=>m.id===e.messageId)?.occurredAt}
    }));
    for (const o of observations) if (o.provenance) o.provenance.extractionRun=extractor.id+":"+extractor.version;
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
    for (const o of observations) {this.authorize(i, "read_observations", [o.domain], purpose); if (!this.observationVisible(i,o,purpose)) this.deny(i,"source_read");}
    const proposals = await mockOrganizer.propose(observations);
    const result = applyProposals(i.subject, observations, proposals, mockOrganizer, this.state.constructs ?? []);
    (this.state.constructs ??= []).push(...result.added);
    (this.state.runs ??= []).push(result.run);
    return result.run;
  }
  constructs(i: Identity, domains: string[], purpose: string) {
    this.authorize(i, "read_domain", domains, purpose);
    const visible = (this.state.constructs ?? []).filter(c => !c.supersededBy?.length && this.constructVisible(i,c,purpose,domains) && c.subject === i.subject && domains.includes(c.domain) &&
      c.evidenceIds.every(id => this.state.observations.some(o => o.id === id && o.subject === i.subject && domains.includes(o.domain) && o.status !== "rejected")));
    const ids=new Set(visible.map(c=>c.id));
    return visible.map(c=>({...c,revisions:i.owner?c.revisions:undefined,possibleConflicts:c.possibleConflicts?.filter(id=>ids.has(id))}));
  }

  synthesisInput(i:Identity,domains:string[],purpose:string) {
    this.authorize(i,"request_analysis",domains,purpose);
    this.authorize(i,"read_observations",domains,purpose);
    this.authorize(i,"read_domain",domains,purpose);
    const observations=this.state.observations.filter(o=>o.subject===i.subject && domains.includes(o.domain) && o.status!=="rejected" && this.observationVisible(i,o,purpose) && this.sourceVisible(i,o.sourceId,purpose,true,o.domain,"request_analysis")).slice(-100);
    const ids=new Set(observations.map(o=>o.id));
    const constructs=(this.state.constructs ?? []).filter(c=>c.subject===i.subject && domains.includes(c.domain) &&
      this.constructVisible(i,c,purpose,domains) && this.constructProcessable(i,c,purpose) && c.evidenceIds.every(id=>ids.has(id)) && (c.links ?? []).every(l=>ids.has(l.observationId)) && (c.dependencyIds ?? []).every(id=>ids.has(id)) && !c.supersededBy?.length).slice(-50);
    return {observations,constructs};
  }
  applySynthesis(i:Identity,domains:string[],purpose:string,raw:unknown,provider:Pick<SynthesisProvider,"id"|"version">, snapshotIds:string[]) {
    const {observations,constructs}=this.synthesisInput(i,domains,purpose);
    const validated=validateOperations(raw,i.subject,observations,constructs);
    const {accepted:ops,rejected}=critique(validated,observations);
    if (ops.some(o=>[...o.evidenceIds,...o.contradictoryIds].some(id=>!snapshotIds.includes(id)))) throw new Error("Evidence changed");
    const run:Run={id:randomUUID(),subject:i.subject,engine:provider.id,version:provider.version,
      rejectedProposals:rejected,processorVersions:{organizer:provider.version,critic:"1",framework:"1.0"},
      observationIds:[...new Set(validated.flatMap(o=>[...o.evidenceIds,...o.contradictoryIds]))],constructIds:[],createdAt:new Date().toISOString()};
    for (const op of ops) {
      const target=constructs.find(c=>c.id===op.targetId);
      if (op.operation==="create_construct") {
        // A rejected or reviewed interpretation cannot be silently restored by reanalysis.
        if (constructs.some(c=>c.status!=="proposed" && c.evidenceIds.some(id=>op.evidenceIds.includes(id)))) continue;
        const result=applyProposals(i.subject,observations,[{name:op.description.slice(0,120),description:op.description,
          domain:op.domain,type:"decision_principle",confidence:"low",contexts:op.conditions,evidenceIds:op.evidenceIds}],
          {id:provider.id,version:provider.version,propose:async()=>[]},this.state.constructs ?? []);
        (this.state.constructs ??= []).push(...result.added);
        for (const c of result.added) {
          c.runId=run.id;
          c.links=c.links?.map(l=>({...l,runId:run.id}));
          c.links?.push(...op.contradictoryIds.map(observationId=>({observationId,relationship:"contradicts" as const,runId:run.id})));
        }
        run.constructIds.push(...result.run.constructIds);
      } else if (op.operation==="merge") {
        this.proposeReconciliation(i,{kind:"merge",constructIds:op.constructIds,description:op.description,reason:op.reason},purpose);
      } else if (op.operation==="split" && target) {
        this.proposeReconciliation(i,{kind:"split",constructId:target.id,parts:op.parts,reason:op.reason},purpose);
      } else if (op.operation==="temporal_revision" && target) {
        this.proposeReconciliation(i,{kind:"temporal",constructId:target.id,description:op.description,validFrom:op.validFrom,reason:op.reason},purpose);
      } else if (op.operation==="qualify_construct" && target) {
        this.proposeReconciliation(i,{kind:"qualify",constructId:target.id,description:op.description,conditions:op.conditions,reason:op.reason},purpose);
      } else if (op.operation==="relate" && op.targetId && op.relatedId && op.relationship) {
        (this.state.relationships ??= []).push({id:randomUUID(),subject:i.subject,sourceId:op.targetId,targetId:op.relatedId,
          type:op.relationship,evidenceIds:op.evidenceIds,contradictoryIds:op.contradictoryIds,status:"proposed",confidence:"low",frameworkVersion:"1.0",runId:run.id});
      } else if (op.operation==="hypothesis") {
        (this.state.hypotheses ??= []).push({id:randomUUID(),subject:i.subject,statement:op.description,scope:op.domain,
          explanation:op.reason,alternatives:op.alternatives,evidenceIds:op.evidenceIds,contradictoryIds:op.contradictoryIds,status:"proposed",runId:run.id});
      }
    }
    (this.state.runs ??= []).push(run);
    return {runId:run.id,constructCount:run.constructIds.length,rejectedCount:rejected.length};
  }

  insightGraph(i:Identity,domains:string[],purpose:string) {
    const constructs=this.constructs(i,domains,purpose).filter(c=>c.status!=="rejected" && !c.supersededBy?.length);
    const ids=new Set(constructs.map(c=>c.id));
    const visibleEvidence=(id:string)=>{
      const o=this.state.observations.find(o=>o.id===id);
      return !!o && domains.includes(o.domain) && this.sourceVisible(i,o.sourceId,purpose,false,o.domain,"read_domain");
    };
    const relationships=(this.state.relationships ?? []).filter(r=>r.subject===i.subject && ids.has(r.sourceId) && ids.has(r.targetId) &&
      [...r.evidenceIds,...r.contradictoryIds].every(visibleEvidence));
    const hypotheses=(this.state.hypotheses ?? []).filter(h=>h.subject===i.subject &&
      [...h.evidenceIds,...h.contradictoryIds].every(visibleEvidence));
    return {constructs,relationships,hypotheses};
  }
  exploration(i:Identity,domains:string[],purpose:string) {
    this.authorize(i,"explore",domains,purpose);
    const graph=this.insightGraph(i,domains,purpose);
    return graph.hypotheses.filter(h=>["proposed","disputed","insufficient_evidence"].includes(h.status)).map(h=>({
      hypothesisId:h.id,uncertainty:h.statement,
      question:"What circumstances would make this interpretation more or less applicable?",
      alternatives:h.alternatives,reason:"Clarify the scope of a provisional explanation.",canSkip:true
    }));
  }
  contextPackage(i:Identity,input:unknown) {
    const q=contextInput.parse(input);
    const items=this.modelContext(i,q);
    const confirmed=items.filter(c=>c.status==="confirmed");
    const provisional=items.filter(c=>c.status!=="confirmed");
    const visibleIds=new Set(items.map(c=>c.id));
    const relationships=(this.state.relationships ?? []).filter(r=>r.subject===i.subject && visibleIds.has(r.sourceId) && visibleIds.has(r.targetId) &&
      [...r.evidenceIds,...r.contradictoryIds].every(id=>{
        const o=this.state.observations.find(o=>o.id===id && o.subject===i.subject);
        return !!o && q.domains.includes(o.domain) && this.sourceVisible(i,o.sourceId,q.purpose,false,o.domain,"read_domain");
      })).map(r=>({sourceId:r.sourceId,targetId:r.targetId,type:r.type,status:r.status}));
    return {schemaVersion:"1.0",purpose:q.purpose,
      profileVersion:this.state.versions?.find(v=>v.subject===i.subject && v.active)?.id ?? "live",
      confirmedInterpretations:confirmed,provisionalInterpretations:provisional,relationships,
      uncertainties:items.map(c=>({id:c.id,interpretationConfidence:c.uncertainty,predictiveUncertainty:"unknown",
        contextualUncertainty:"unknown",askWhen:"Ask the individual if the current situation differs from the recorded context."}))};
  }
  uncertainties(i:Identity,input:unknown) {
    const q=contextInput.parse(input);
    return this.modelContext(i,q).map(c=>({id:c.id,interpretationConfidence:c.uncertainty,
      evidenceCoverage:c.evidenceIds.length===1?"single_source":"multiple_links",
      predictiveUncertainty:"unknown",contextualUncertainty:"unknown",askWhen:"The situation differs from the recorded context."}));
  }
  recentChanges(i:Identity,input:unknown) {
    const q=contextInput.parse(input);
    const visible=new Map(this.modelContext(i,q).map(c=>[c.id,c]));
    return (this.state.constructs ?? []).filter(c=>visible.has(c.id))
      .map(c=>({id:c.id,status:c.status,statement:c.description,at:c.revisions?.at(-1)?.at ?? c.createdAt}))
      .sort((a,b)=>b.at.localeCompare(a.at)).slice(0,q.max_items);
  }
  submitCorrection(i:Identity,raw:unknown,purpose:string) {
    const b=z.object({statement:z.string().min(1).max(4000),source_excerpt:z.string().min(1).max(4000),
      domain,external_source_id:z.string().min(1).max(250),context:z.string().max(500).default("")}).strict().parse(raw);
    this.authorize(i,"propose_corrections",[b.domain],purpose);
    // An application can report a correction. Only the owner can confirm it.
    return this.submit(i,{...b,observation_type:"third_party_report",context:("Correction awaiting owner review. "+b.context).slice(0,500)},purpose);
  }
  submitHypothesis(i:Identity,raw:unknown,purpose:string) {
    const b=z.object({domain,statement:z.string().min(1).max(2000),explanation:z.string().min(1).max(2000),
      alternatives:z.array(z.string().max(500)).max(10),evidenceIds:z.array(z.string().uuid()).min(1).max(20)}).strict().parse(raw);
    this.authorize(i,"propose_hypotheses",[b.domain],purpose);
    this.authorize(i,"read_observations",[b.domain],purpose);
    for (const id of b.evidenceIds) {
      const o=this.state.observations.find(o=>o.id===id && o.subject===i.subject && o.domain===b.domain && o.status!=="rejected");
      if (!o || !this.observationVisible(i,o,purpose) || !this.sourceVisible(i,o.sourceId,purpose,true,o.domain,"propose_hypotheses")) this.deny(i,"hypothesis_evidence");
    }
    const runId=randomUUID(), id=randomUUID();
    (this.state.hypotheses ??= []).push({id,subject:i.subject,statement:b.statement,explanation:b.explanation,scope:b.domain,
      alternatives:b.alternatives,evidenceIds:b.evidenceIds,contradictoryIds:[],status:"proposed",runId});
    (this.state.runs ??= []).push({id:runId,subject:i.subject,engine:"agent-hypothesis",version:"1",
      observationIds:b.evidenceIds,constructIds:[],createdAt:new Date().toISOString()});
    this.audit(i,"submit_hypothesis",true);return {id,status:"proposed"};
  }
  proposeReconciliation(i:Identity,raw:unknown,purpose:string) {
    const op=reconciliationSchema.parse(raw);
    const ids=planIds(op);
    if (new Set(ids).size!==ids.length) throw new Error("Duplicate constructs");
    const cs=(this.state.constructs ?? []).filter(c=>c.subject===i.subject && ids.includes(c.id));
    if (cs.length!==ids.length || cs.some(c=>c.status==="rejected" || c.supersededBy?.length)) this.deny(i,"reconcile");
    for (const c of cs) {
      this.authorize(i,"request_analysis",[c.domain],purpose);
      this.authorize(i,"read_domain",[c.domain],purpose);
      if (!this.constructVisible(i,c,purpose,[c.domain]) || !this.constructProcessable(i,c,purpose)) this.deny(i,"reconcile");
    }
    if (new Set(cs.map(c=>c.domain)).size!==1 || new Set(cs.map(c=>c.frameworkVersion)).size!==1) throw new Error("Incompatible constructs");
    if (op.kind==="split" && op.parts.some(p=>p.evidenceIds.some(id=>!cs[0].evidenceIds.includes(id)))) throw new Error("Split evidence outside original");
    const plan:Plan={id:randomUUID(),subject:i.subject,operation:op,constructIds:ids,fingerprint:fingerprint(cs),status:"proposed",createdAt:new Date().toISOString()};
    (this.state.plans ??= []).push(plan);this.audit(i,"propose_reconciliation",true);
    return {id:plan.id,status:plan.status};
  }
  reviewReconciliation(i:Identity,id:string,approve:boolean) {
    if (!i.owner) this.deny(i,"review_reconciliation");
    const plan=this.state.plans?.find(p=>p.id===id && p.subject===i.subject);
    if (!plan || plan.status!=="proposed") throw new Conflict("Plan unavailable");
    if (!approve) {plan.status="rejected";this.audit(i,"reject_reconciliation",true);return plan;}
    const cs=(this.state.constructs ?? []).filter(c=>c.subject===i.subject && plan.constructIds.includes(c.id));
    if (cs.length!==plan.constructIds.length || fingerprint(cs)!==plan.fingerprint) throw new Conflict("Constructs changed");
    const op=plan.operation, now=new Date().toISOString(), runId=randomUUID();
    const children:Construct[]=[];
    const make=(base:Construct,description:string,evidenceIds:string[],contexts=base.contexts)=>{
      if (!evidenceIds.length || evidenceIds.some(id=>!this.state.observations.some(o=>o.id===id && o.subject===i.subject && o.status!=="rejected"))) throw new Conflict("Evidence unavailable");
      const child:Construct={...base,id:randomUUID(),name:description.slice(0,120),description,evidenceIds:[...new Set(evidenceIds)],contexts,
        status:"proposed",runId,createdAt:now,links:evidenceIds.map(observationId=>({observationId,relationship:"supports",runId}))};
      child.parentConstructIds=cs.map(c=>c.id);
      child.sourceDependencyIds=[...new Set(cs.flatMap(c=>[...(c.sourceDependencyIds ?? []),...(c.revisions ?? []).map(r=>r.correctionSourceId)]))];
      child.dependencyIds=[...new Set(cs.flatMap(c=>[...c.evidenceIds,...(c.dependencyIds ?? []),...(c.links ?? []).map(l=>l.observationId)]))];
      delete child.revisions;delete child.supersededBy;delete child.possibleConflicts;
      children.push(child);return child;
    };
    if (op.kind==="merge") {
      make(cs[0],op.description,[...new Set(cs.flatMap(c=>c.evidenceIds))]);
    } else if (op.kind==="split") {
      for (const part of op.parts) make(cs[0],part.description,part.evidenceIds);
    } else if (op.kind==="qualify") {
      make(cs[0],op.description,cs[0].evidenceIds,op.conditions);
    } else {
      if (Date.parse(op.validFrom)>Date.now()) throw new Conflict("Future temporal revisions require later review");
      const child=make(cs[0],op.description,cs[0].evidenceIds);child.validFrom=op.validFrom;
    }
    // Previous records and corrections remain addressable. Approval is always explicit.
    for (const c of cs) c.supersededBy=children.map(x=>x.id);
    (this.state.constructs ??= []).push(...children);
    (this.state.runs ??= []).push({id:runId,subject:i.subject,engine:"owner-reconciliation",version:"1",
      observationIds:[...new Set(children.flatMap(c=>c.evidenceIds))],constructIds:children.map(c=>c.id),createdAt:now});
    plan.status="applied";plan.appliedIds=children.map(c=>c.id);
    plan.correctionSourceId=this.recordCorrection(i,{planId:id,action:op.kind,previousIds:plan.constructIds,newIds:plan.appliedIds,reason:op.reason});
    this.audit(i,"review_reconciliation",true);return plan;
  }
  private recordCorrection(i:Identity,content:unknown) {
    const text=JSON.stringify(content);
    const id=randomUUID();
    this.state.sources.push({id,subject:i.subject,app:i.app,externalId:randomUUID(),category:"correction",
      hash:createHash("sha256").update(text).digest("hex"),encrypted:this.vault.seal(text,i.subject),
      sensitivity:classifyPersonalText(text),createdAt:new Date().toISOString(),version:1});
    return id;
  }
  createVersion(i:Identity,label:string) {
    if (!i.owner) this.deny(i,"create_version");
    const cs=structuredClone((this.state.constructs ?? []).filter(c=>c.subject===i.subject && !c.supersededBy?.length));
    const active=this.state.versions?.find(v=>v.subject===i.subject && v.active);
    const v:ProfileVersion={id:randomUUID(),subject:i.subject,label,createdAt:new Date().toISOString(),framework:"psychmap-starter@1.0",
      constructs:cs,fingerprint:fingerprint(cs),active:false,parentId:active?.id};
    (this.state.versions ??= []).push(v);this.audit(i,"create_version",true);
    return {id:v.id,active:v.active,fingerprint:v.fingerprint};
  }
  compareVersions(i:Identity,a:string,b:string) {
    if (!i.owner) this.deny(i,"compare_versions");
    const find=(id:string)=>this.state.versions?.find(v=>v.id===id && v.subject===i.subject);
    const left=find(a),right=find(b);
    if (!left || !right) throw new Conflict("Version unavailable");
    const old=new Map(left.constructs.map(c=>[c.id,JSON.stringify(c)]));
    const next=new Map(right.constructs.map(c=>[c.id,JSON.stringify(c)]));
    this.audit(i,"compare_versions",true);
    return {added:[...next.keys()].filter(id=>!old.has(id)),removed:[...old.keys()].filter(id=>!next.has(id)),
      changed:[...next.keys()].filter(id=>old.has(id) && old.get(id)!==next.get(id))};
  }
  activateVersion(i:Identity,id:string) {
    if (!i.owner) this.deny(i,"activate_version");
    const v=this.state.versions?.find(v=>v.id===id && v.subject===i.subject);
    if (!v || v.invalidated) throw new Conflict("Version unavailable");
    // Activation selects a snapshot for inspection. It cannot restore deleted evidence or overwrite corrections.
    for (const c of v.constructs) {
      const live=this.state.constructs?.find(x=>x.id===c.id && x.subject===i.subject);
      if (!live || fingerprint([live])!==fingerprint([c]) ||
        c.evidenceIds.some(e=>!this.state.observations.some(o=>o.id===e && o.subject===i.subject && o.status!=="rejected")))
        throw new Conflict("Snapshot is stale or contains deleted evidence");
    }
    for (const other of this.state.versions ?? []) if (other.subject===i.subject) other.active=other.id===id;
    this.audit(i,"activate_version",true);return {id,active:true};
  }
  listVersions(i:Identity) {
    if (!i.owner) this.deny(i,"list_versions");
    return (this.state.versions ?? []).filter(v=>v.subject===i.subject).map(({constructs,...v})=>({...v,count:constructs.length}));
  }
  reviewHypothesis(i:Identity,id:string,status:Hypothesis["status"],reason:string) {
    if (!i.owner) this.deny(i,"review_hypothesis");
    const h=this.state.hypotheses?.find(h=>h.id===id && h.subject===i.subject);
    if (!h) this.deny(i,"review_hypothesis");
    const text=JSON.stringify({hypothesisId:id,previous:h.status,status,reason});
    this.state.sources.push({id:randomUUID(),subject:i.subject,app:i.app,externalId:randomUUID(),
      hash:createHash("sha256").update(text).digest("hex"),encrypted:this.vault.seal(text,i.subject),
      sensitivity:classifyPersonalText(text),createdAt:new Date().toISOString(),version:1});
    h.status=status;this.audit(i,"review_hypothesis",true);return h;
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
  listSources(i:Identity) {
    if (!i.owner) this.deny(i,"list_sources");
    this.audit(i,"list_sources",true);
    return this.state.sources.filter(s=>s.subject===i.subject).map(s=>({
      id:s.id,app:s.app,category:s.category ?? (s.kind==="conversation"?"conversation":"agent_submission"),
      createdAt:s.createdAt,sensitivity:s.sensitivity ?? "sensitive",processing:this.state.jobs?.filter(j=>j.sourceId===s.id).at(-1)?.status ?? s.processing
    })).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  }
  deletionImpact(i:Identity,id:string) {
    if (!i.owner) this.deny(i,"deletion_impact");
    if (!this.state.sources.some(s=>s.id===id && s.subject===i.subject)) this.deny(i,"deletion_impact");
    const obs=new Set(this.state.observations.filter(o=>o.sourceId===id && o.subject===i.subject).map(o=>o.id));
    const depends=(ids:string[])=>ids.some(id=>obs.has(id));
    const cs=(this.state.constructs ?? []).filter(c=>c.subject===i.subject && (depends(c.evidenceIds) || depends(c.dependencyIds ?? []) ||
      c.links?.some(l=>obs.has(l.observationId)) || c.revisions?.some(r=>r.correctionSourceId===id)));
    const ids=new Set(cs.map(c=>c.id));
    this.audit(i,"deletion_impact",true);
    return {observations:obs.size,constructs:cs.length,
      relationships:(this.state.relationships ?? []).filter(r=>r.subject===i.subject && (ids.has(r.sourceId)||ids.has(r.targetId)||depends([...r.evidenceIds,...r.contradictoryIds]))).length,
      hypotheses:(this.state.hypotheses ?? []).filter(h=>h.subject===i.subject && depends([...h.evidenceIds,...h.contradictoryIds])).length,
      versions:(this.state.versions ?? []).filter(v=>v.subject===i.subject && v.constructs.some(c=>ids.has(c.id)||depends(c.evidenceIds))).length};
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
    if (!i.owner) {
      const d=source.domain ?? this.state.observations.find(o=>o.sourceId===id)?.domain;
      if (!d || !this.allowed(i,"submit_sources",[d],source.purpose ?? this.state.jobs?.find(j=>j.sourceId===id && j.app===i.app)?.purpose ?? ""))
        this.deny(i,"submission_status");
      if (!this.sourceVisible(i,id,source.purpose ?? this.state.jobs?.find(j=>j.sourceId===id && j.app===i.app)?.purpose ?? "",false,d,"submit_sources")) this.deny(i,"submission_status");
    }
    this.audit(i,"submission_status",true);
    return {sourceId:id,processing:this.state.jobs?.filter(j=>j.sourceId===id).at(-1)?.status ?? source.processing ?? "applied"};
  }
  modelContext(i: Identity, input: unknown) {
    const q = contextInput.parse(input);
    this.authorize(i, "read_domain", q.domains, q.purpose);
    const terms = q.query.toLowerCase().split(/\W+/).filter(t=>t.length>3);
    const active=this.state.versions?.find(v=>v.subject===i.subject && v.active);
    const activeIds=active?new Set(active.constructs.map(c=>c.id)):undefined;
    return (this.state.constructs ?? []).filter(c=>(!activeIds || activeIds.has(c.id)) && c.subject===i.subject && q.domains.includes(c.domain) && !c.supersededBy?.length && this.constructVisible(i,c,q.purpose,q.domains) && c.status!=="rejected" &&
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
    for (const j of this.state.jobs ?? []) if (j.sourceId===id && j.subject===i.subject && j.status!=="applied") {j.status="cancelled"; delete j.lease;}
    const ids = new Set(this.state.observations.filter(o=>o.sourceId===id && o.subject===i.subject).map(o=>o.id));
    const correctionChildren=new Set((this.state.plans ?? []).filter(p=>p.subject===i.subject && p.correctionSourceId===id).flatMap(p=>p.appliedIds ?? []));
    const affected = new Set((this.state.constructs ?? []).filter(c=>c.subject===i.subject && (correctionChildren.has(c.id) || c.sourceDependencyIds?.includes(id) || c.evidenceIds.some(x=>ids.has(x)) || c.links?.some(l=>ids.has(l.observationId)) || c.dependencyIds?.some(id=>ids.has(id)) || c.revisions?.some(r=>r.correctionSourceId===id))).map(c=>c.id));
    this.state.versions=(this.state.versions ?? []).filter(v=>{
      const invalid=v.subject===i.subject && v.constructs.some(c=>c.evidenceIds.some(id=>ids.has(id)) ||
        c.links?.some(l=>ids.has(l.observationId)) || c.dependencyIds?.some(id=>ids.has(id)) || c.sourceDependencyIds?.includes(id) || affected.has(c.id));
      if (invalid && v.active) {v.constructs=[];v.fingerprint=fingerprint([]);v.invalidated=true;return true;}
      return !invalid;
    });
    this.state.plans=(this.state.plans ?? []).filter(p=>p.subject!==i.subject || (p.correctionSourceId!==id && !p.constructIds.some(id=>affected.has(id))));
    this.state.relationships=(this.state.relationships ?? []).filter(r=>r.subject!==i.subject || (!affected.has(r.sourceId) && !affected.has(r.targetId) && ![...r.evidenceIds,...r.contradictoryIds].some(x=>ids.has(x))));
    this.state.hypotheses=(this.state.hypotheses ?? []).filter(h=>h.subject!==i.subject || ![...h.evidenceIds,...h.contradictoryIds].some(x=>ids.has(x)));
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
      hash: createHash("sha256").update(content).digest("hex"), encrypted: this.vault.seal(content, i.subject), category:"correction",sensitivity:classifyPersonalText(content),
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
    return this.state.observations.filter(o => o.subject === i.subject && q.domains.includes(o.domain) && this.observationVisible(i,o,q.purpose) && o.status !== "rejected")
      .map(o => ({ o, score: terms.filter(t => (o.statement+" "+o.context).toLowerCase().includes(t)).length }))
      .filter(x => !terms.length || x.score > 0).sort((a,b) => b.score-a.score).slice(0,q.max_items)
      .map(({o}) => ({ id: o.id, statement: o.statement, domain: o.domain, context: o.context, status: o.status,
        attribution: o.observation_type === "ai_generated_inference" ? "inference" : o.app === "owner" ? "self-reported" : "agent-submitted, unverified", sourceId: o.sourceId }));
  }
}

