import Fastify from "fastify";
import { z } from "zod";
import rateLimit from "@fastify/rate-limit";
import { config, Store } from "./store.js";
import { PsychMap } from "./core.js";
import { authenticate } from "./identity.js";
import { createMcp } from "./tools.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

const vault = config();
const store = new Store(process.env.DATABASE_URL ?? "", vault);
const app = Fastify({ logger: false, bodyLimit: 256 * 1024 });
await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });
app.get("/health", async () => { await store.pool.query("SELECT 1"); return { ok: true }; });
app.addHook("preHandler", async (req) => {
  if (req.url === "/health") return;
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });
  authenticate(header.slice(7));
});
const identity = (header?: string) => authenticate(header?.slice(7));
app.post("/v1/observations", async req => {
  const i = identity(req.headers.authorization);
  const b = req.body as { observation: unknown; purpose: string };
  return store.transaction(s => new PsychMap(s, vault).submit(i, b.observation, b.purpose));
});
app.post("/v1/context/query", async req => {
  const i = identity(req.headers.authorization);
  return store.transaction(s => new PsychMap(s, vault).context(i, req.body));
});
app.post("/v1/grants", async req => {
  const i = identity(req.headers.authorization);
  return store.transaction(s => new PsychMap(s, vault).grant(i, req.body));
});
app.delete<{ Params: { id: string } }>("/v1/grants/:id", async req => {
  const i = identity(req.headers.authorization);
  await store.transaction(s => new PsychMap(s, vault).revoke(i, req.params.id)); return { revoked: true };
});
app.post<{ Params: { id: string } }>("/v1/observations/:id/review", async req => {
  const i = identity(req.headers.authorization);
  const body = z.object({ decision: z.enum(["confirmed", "rejected"]), reason: z.string().max(4000) }).strict().parse(req.body);
  return store.transaction(s => new PsychMap(s, vault).review(i, req.params.id, body.decision, body.reason));
});
app.get("/v1/audit", async req => {
  const i = identity(req.headers.authorization);
  if (!i.owner) throw Object.assign(new Error("Access denied"), { statusCode: 403 });
  return store.transaction(s => s.audit.filter(a => a.subject === i.subject));
});
app.post("/v1/exports", async req => {
  const i = identity(req.headers.authorization);
  return store.transaction(s => new PsychMap(s, vault).context(i, req.body));
});
app.post("/mcp", async (req, reply) => {
  const i = identity(req.headers.authorization);
  const server = createMcp((op, args) => store.transaction(s => {
    const map = new PsychMap(s, vault);
    if (op === "submit") return map.submit(i, args.observation, String(args.purpose));
    return map.context(i, args);
  }));
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await server.connect(transport);
  reply.hijack();
  await transport.handleRequest(req.raw, reply.raw, req.body);
  reply.raw.on("close", () => { void server.close(); });
});
app.setErrorHandler((error, _req, reply) => {
  const err = error instanceof Error ? error : new Error("Internal error");
  const code = err.name === "ZodError" ? 400 : (err as Error & { statusCode?: number }).statusCode ?? 500;
  void reply.code(code).send({ error: code >= 500 ? "Internal error" : err.message });
});
app.addHook("onClose", async () => { await store.pool.end(); });
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { void app.close(); });
await app.listen({ host: "127.0.0.1", port: Number(process.env.PORT ?? 3100) });
