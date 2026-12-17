import { llmSynthesis, ruleSynthesis } from "./synthesis.js";
import { workOnce } from "./worker.js";
import Fastify, { type FastifyRequest } from "fastify";
import type { Identity } from "./core.js";
import { z } from "zod";
import rateLimit from "@fastify/rate-limit";
import { compatibleExtractor, mockExtractor } from "./intelligence.js";
import { config, Store } from "./store.js";
import { PsychMap } from "./core.js";
import { authenticate } from "./identity.js";
import { createMcp } from "./tools.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

const extractor = process.env.PSYCHMAP_MODEL_URL && process.env.PSYCHMAP_MODEL
  ? compatibleExtractor(process.env.PSYCHMAP_MODEL_URL, process.env.PSYCHMAP_MODEL, process.env.PSYCHMAP_MODEL_KEY) : mockExtractor;
const vault = config();
const store = new Store(process.env.DATABASE_URL ?? "", vault);
const app = Fastify({ logger: false, bodyLimit: 256 * 1024 });
await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });
app.get("/health", async () => { await store.pool.query("SELECT 1"); return { ok: true }; });
const identities=new WeakMap<FastifyRequest,Identity>();
app.addHook("preHandler", async (req) => {
  if (req.url === "/health" || req.url === "/.well-known/oauth-protected-resource") return;
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });
  identities.set(req,await authenticate(header.slice(7)));
});
const identity = (req:FastifyRequest):Identity => {
  const i=identities.get(req);
  if (!i) throw Object.assign(new Error("Unauthorized"),{statusCode:401});
  return i;
};
app.post("/v1/observations", async req => {
  const i = identity(req);
  const b = req.body as { observation: unknown; purpose: string };
  return store.transaction(i.subject, async s => { const map = new PsychMap(s, vault); const r = map.submit(i, b.observation, b.purpose);
    const run = await map.organizeSubmission(i, r.id, b.purpose); return {...r, runId:run.id, processing:run.id ? "applied" : "awaiting_analysis"}; });
});
app.post("/v1/sources", async req => {
  const i = identity(req);
  const b = z.object({source:z.unknown(), purpose:z.string().min(1)}).strict().parse(req.body);
  return store.transaction(i.subject, s => new PsychMap(s, vault).submitSource(i, b.source, b.purpose));
});
app.post("/v1/sources/:id/process", async req => {
  const i = identity(req);
  const {id} = z.object({id:z.string().uuid()}).parse(req.params);
  const {purpose} = z.object({purpose:z.string().min(1)}).parse(req.body);
  return store.transaction(i.subject, s => new PsychMap(s, vault).enqueue(i,id,purpose));
});
app.get("/v1/sources/:id/status", async req => {
  const i = identity(req);
  const {id} = z.object({id:z.string().uuid()}).parse(req.params);
  return store.transaction(i.subject, s => {
    return new PsychMap(s,vault).submissionStatus(i,id);
  });
});
app.post("/v1/context/query", async req => {
  const i = identity(req);
  return store.transaction(i.subject, s => new PsychMap(s, vault).context(i, req.body));
});
app.get("/v1/grants", async req => {
  const i=identity(req);
  return store.transaction(i.subject, s=>new PsychMap(s,vault).listGrants(i));
});
app.post("/v1/grants", async req => {
  const i = identity(req);
  return store.transaction(i.subject, s => new PsychMap(s, vault).grant(i, req.body));
});
app.delete<{ Params: { id: string } }>("/v1/grants/:id", async req => {
  const i = identity(req);
  await store.transaction(i.subject, s => new PsychMap(s, vault).revoke(i, req.params.id)); return { revoked: true };
});
app.post<{ Params: { id: string } }>("/v1/observations/:id/review", async req => {
  const i = identity(req);
  const body = z.object({ decision: z.enum(["confirmed", "rejected"]), reason: z.string().max(4000) }).strict().parse(req.body);
  return store.transaction(i.subject, s => new PsychMap(s, vault).review(i, req.params.id, body.decision, body.reason));
});
app.post("/v1/corrections",async req=>{
  const i=identity(req);
  const b=z.object({correction:z.unknown(),purpose:z.string().min(1)}).strict().parse(req.body);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).submitCorrection(i,b.correction,b.purpose));
});
app.post("/v1/hypotheses",async req=>{
  const i=identity(req);
  const b=z.object({hypothesis:z.unknown(),purpose:z.string().min(1)}).strict().parse(req.body);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).submitHypothesis(i,b.hypothesis,b.purpose));
});
app.post("/v1/reconciliation",async req=>{
  const i=identity(req);
  const b=z.object({operation:z.unknown(),purpose:z.string().min(1)}).strict().parse(req.body);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).proposeReconciliation(i,b.operation,b.purpose));
});
app.post("/v1/reconciliation/:id/review",async req=>{
  const i=identity(req);
  const {id}=z.object({id:z.string().uuid()}).parse(req.params);
  const {approve}=z.object({approve:z.boolean()}).strict().parse(req.body);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).reviewReconciliation(i,id,approve));
});
app.get("/v1/reconciliation",async req=>{
  const i=identity(req);
  if (!i.owner) throw Object.assign(new Error("Denied"),{statusCode:403});
  return store.transaction(i.subject,s=>(s.plans ?? []).filter(p=>p.subject===i.subject));
});
app.post("/v1/versions",async req=>{
  const i=identity(req);
  const {label}=z.object({label:z.string().min(1).max(200)}).strict().parse(req.body);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).createVersion(i,label));
});
app.get("/v1/versions",async req=>{
  const i=identity(req);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).listVersions(i));
});
app.post("/v1/versions/compare",async req=>{
  const i=identity(req);
  const {a,b}=z.object({a:z.string().uuid(),b:z.string().uuid()}).strict().parse(req.body);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).compareVersions(i,a,b));
});
app.post("/v1/versions/:id/activate",async req=>{
  const i=identity(req);
  const {id}=z.object({id:z.string().uuid()}).parse(req.params);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).activateVersion(i,id));
});
app.post("/v1/context/package",async req=>{
  const i=identity(req);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).contextPackage(i,req.body));
});
app.post("/v1/context/uncertainties",async req=>{
  const i=identity(req);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).uncertainties(i,req.body));
});
app.post("/v1/context/changes",async req=>{
  const i=identity(req);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).recentChanges(i,req.body));
});
app.post("/v1/context/questions",async req=>{
  const i=identity(req);
  const b=z.object({domains:z.array(z.enum(["preferences","decision_making","communication","identity","values","motivations","goals","personality","cognition","behavior","beliefs","social_relationships","experiences","competencies","environment","current_state","uncertainty"])).min(1),purpose:z.string().min(1)}).strict().parse(req.body);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).exploration(i,b.domains,b.purpose));
});
app.post("/v1/insights/query",async req=>{
  const i=identity(req);
  const b=z.object({domains:z.array(z.enum(["preferences","decision_making","communication","identity","values","motivations","goals","personality","cognition","behavior","beliefs","social_relationships","experiences","competencies","environment","current_state","uncertainty"])).min(1),purpose:z.string().min(1)}).strict().parse(req.body);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).insightGraph(i,b.domains,b.purpose));
});
app.post("/v1/hypotheses/:id/review",async req=>{
  const i=identity(req);
  const {id}=z.object({id:z.string().uuid()}).parse(req.params);
  const b=z.object({status:z.enum(["proposed","under_investigation","supported","partially_supported","disputed","rejected","superseded","insufficient_evidence"]),reason:z.string().max(4000)}).strict().parse(req.body);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).reviewHypothesis(i,id,b.status,b.reason));
});
app.post("/v1/analysis/synthesize", async req=>{
  const i=identity(req);
  const b=z.object({domains:z.array(z.enum(["preferences","decision_making","communication","identity","values","motivations","goals","personality","cognition","behavior","beliefs","social_relationships","experiences","competencies","environment","current_state","uncertainty"])).min(1),purpose:z.string().min(1),provider:z.enum(["rules","llm"]).default("rules")}).strict().parse(req.body);
  const provider=b.provider==="llm" && process.env.PSYCHMAP_MODEL_URL && process.env.PSYCHMAP_MODEL
    ? llmSynthesis(process.env.PSYCHMAP_MODEL_URL,process.env.PSYCHMAP_MODEL,process.env.PSYCHMAP_MODEL_KEY) : ruleSynthesis;
  if (b.provider==="llm" && provider===ruleSynthesis) throw Object.assign(new Error("LLM not configured"),{statusCode:400});
  if (b.provider==="llm" && !i.owner) throw Object.assign(new Error("Owner required for model processing"),{statusCode:403});
  const input=await store.transaction(i.subject,s=>new PsychMap(s,vault).synthesisInput(i,b.domains,b.purpose));
  const output=await provider.propose(input.observations,input.constructs);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).applySynthesis(i,b.domains,b.purpose,output,provider,input.observations.map(o=>o.id)));
});
app.post("/v1/sources/:id/restrict",async req=>{
  const i=identity(req);
  const {id}=z.object({id:z.string().uuid()}).parse(req.params);
  const b=z.object({level:z.enum(["ordinary","sensitive","highly_sensitive","restricted_professional","restricted_clinical"]),apps:z.array(z.string()).optional(),processingAllowed:z.boolean()}).strict().parse(req.body);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).restrictSource(i,id,b.level,b.apps,b.processingAllowed));
});
app.post("/v1/context/compiled", async req => {
  const i=identity(req);
  return store.transaction(i.subject, s=>new PsychMap(s,vault).modelContext(i,req.body));
});
app.post("/v1/analysis/reprocess", async req => {
  const i=identity(req);
  const b=z.object({ids:z.array(z.string().uuid()).min(1).max(100),purpose:z.string().min(1)}).parse(req.body);
  return store.transaction(i.subject, s=>new PsychMap(s,vault).reprocess(i,b.ids,b.purpose));
});
app.get("/v1/sources",async req=>{
  const i=identity(req);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).listSources(i));
});
app.get("/v1/sources/:id/impact",async req=>{
  const i=identity(req);
  const {id}=z.object({id:z.string().uuid()}).parse(req.params);
  return store.transaction(i.subject,s=>new PsychMap(s,vault).deletionImpact(i,id));
});
app.get("/v1/sources/:id", async req => {
  const i=identity(req);
  const {id}=z.object({id:z.string().uuid()}).parse(req.params);
  return store.transaction(i.subject, s=>new PsychMap(s,vault).inspectSource(i,id));
});
app.delete("/v1/sources/:id", async req => {
  const i=identity(req);
  const {id}=z.object({id:z.string().uuid()}).parse(req.params);
  return store.transaction(i.subject, s=>new PsychMap(s,vault).deleteSource(i,id));
});
app.post("/v1/analysis", async req => {
  const i = identity(req);
  const body = z.object({ ids: z.array(z.string().uuid()).min(1).max(100), purpose: z.string().min(1) }).strict().parse(req.body);
  return store.transaction(i.subject, s => new PsychMap(s, vault).organize(i, body.ids, body.purpose));
});
app.post("/v1/constructs/query", async req => {
  const i = identity(req);
  const body = z.object({ domains: z.array(z.enum(["preferences","decision_making","communication","identity","values","motivations","goals","personality","cognition","behavior","beliefs","social_relationships","experiences","competencies","environment","current_state","uncertainty"])).min(1), purpose: z.string().min(1) }).strict().parse(req.body);
  return store.transaction(i.subject, s => new PsychMap(s, vault).constructs(i, body.domains, body.purpose));
});
app.post("/v1/evidence/inspect", async req => {
  const i = identity(req);
  const b = z.object({ids:z.array(z.string().uuid()).max(100)}).parse(req.body);
  return store.transaction(i.subject, s=>new PsychMap(s,vault).inspectEvidence(i,b.ids));
});
app.post("/v1/constructs/:id/review", async req => {
  const i = identity(req);
  const {id} = z.object({id:z.string().uuid()}).parse(req.params);
  const b = z.object({decision:z.enum(["confirmed","rejected","proposed"]), description:z.string().min(1).max(2000), reason:z.string().max(4000)}).parse(req.body);
  return store.transaction(i.subject, s=>new PsychMap(s,vault).reviewConstruct(i,id,b.decision,b.description,b.reason));
});
app.get("/v1/audit", async req => {
  const i = identity(req);
  if (!i.owner) throw Object.assign(new Error("Access denied"), { statusCode: 403 });
  return store.transaction(i.subject, s => s.audit.filter(a => a.subject === i.subject));
});
app.post("/v1/exports", async req => {
  const i = identity(req);
  return store.transaction(i.subject, s => new PsychMap(s, vault).exportModel(i, req.body));
});
// The authorization server is external. Publish protected-resource metadata for MCP clients.
app.get("/.well-known/oauth-protected-resource",async (_req,reply)=>{
  if (process.env.PSYCHMAP_AUTH_MODE!=="oidc") return reply.code(404).send();
  return {resource:process.env.PSYCHMAP_OIDC_AUDIENCE,authorization_servers:[process.env.PSYCHMAP_OIDC_ISSUER]};
});
app.post("/mcp", async (req, reply) => {
  const i = identity(req);
  const server = createMcp((op, args) => store.transaction<unknown>(i.subject, s => {
    const map = new PsychMap(s, vault);
    if (op === "package") return map.contextPackage(i,args);
    if (op === "correction") return map.submitCorrection(i,args.correction,String(args.purpose));
    if (op === "hypothesis") return map.submitHypothesis(i,args.hypothesis,String(args.purpose));
    if (op === "answer") return map.submit(i,args.observation,String(args.purpose));
    if (op === "uncertainties") return map.uncertainties(i,args);
    if (op === "changes") return map.recentChanges(i,args);
    if (op === "questions") return map.exploration(i,args.domains as string[],String(args.purpose));
    if (op === "submit") return (async () => { const r = map.submit(i, args.observation, String(args.purpose)); const run = await map.organizeSubmission(i,r.id,String(args.purpose)); return {...r, runId:run.id, processing:run.id ? "applied" : "awaiting_analysis"}; })();
    if (op === "source") return map.submitSource(i,args.source,String(args.purpose));
    if (op === "compiled") return map.modelContext(i,args);
    if (op === "status") return map.submissionStatus(i,String(args.id));
    if (op === "process") return map.enqueue(i,String(args.id),String(args.purpose));
    if (op === "constructs") return map.constructs(i, args.domains as string[], String(args.purpose));
    if (op === "organize") return map.organize(i, args.ids as string[], String(args.purpose));
    return map.context(i, args);
  }));
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await server.connect(transport);
  reply.hijack();
  await transport.handleRequest(req.raw, reply.raw, req.body);
  reply.raw.on("close", () => { void server.close(); });
});
app.setErrorHandler((error, req, reply) => {
  const err = error instanceof Error ? error : new Error("Internal error");
  const code = err.name === "ZodError" ? 400 : (err as Error & { statusCode?: number }).statusCode ?? 500;
  if (code===401 && process.env.PSYCHMAP_AUTH_MODE==="oidc") {
    const resource=process.env.PSYCHMAP_PUBLIC_RESOURCE_URL;
    if (resource && /^https:\/\//.test(resource)) reply.header("WWW-Authenticate",'Bearer resource_metadata="'+new URL("/.well-known/oauth-protected-resource",resource).href+'"');
  }
  void reply.code(code).send({ error: code >= 500 ? "Internal error" : err.message });
});
app.addHook("onClose", async () => { await store.pool.end(); });
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { void app.close(); });
await app.listen({ host: "127.0.0.1", port: Number(process.env.PORT ?? 3100) });

// Each tick finishes before the next begins. Leases allow additional server instances.
let working=false;
const timer=setInterval(()=>{if (working) return; working=true;
  void workOnce(store,vault,extractor).catch(()=>{}).finally(()=>{working=false;});
},1000);
timer.unref();
