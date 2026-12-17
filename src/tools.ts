import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { sourceInput } from "./intelligence.js";
import { observationInput, contextInput } from "./core.js";
export function createMcp(run: (op: string, args: Record<string, unknown>) => Promise<unknown>) {
  const server = new McpServer({ name: "psychmap", version: "0.1.0" });
  const result = async (op: string, args: Record<string, unknown>) => {
    try { return { content: [{ type: "text" as const, text: JSON.stringify(await run(op, args)) }] }; }
    catch { return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({version:1,code:"request_denied_or_invalid"}) }] }; }
  };
  const correction=observationInput.pick({statement:true,source_excerpt:true,domain:true,external_source_id:true,context:true});
  const hypothesis=z.object({domain:contextInput.shape.domains.element,statement:z.string().min(1).max(2000),
    explanation:z.string().min(1).max(2000),alternatives:z.array(z.string().max(500)).max(10),
    evidenceIds:z.array(z.string().uuid()).min(1).max(20)}).strict();
  server.registerTool("submit_correction",{description:"Report a correction for owner review.",inputSchema:{correction,purpose:z.string().min(1)}},args=>result("correction",args));
  server.registerTool("submit_hypothesis",{description:"Propose a scoped, evidence-linked hypothesis.",inputSchema:{hypothesis,purpose:z.string().min(1)}},args=>result("hypothesis",args));
  server.registerTool("submit_answer",{description:"Submit a human answer as attributed evidence.",inputSchema:{observation:observationInput,purpose:z.string().min(1)}},args=>result("answer",args));
  server.registerTool("get_context_package",{description:"Retrieve compact contextual interpretations with uncertainty.",inputSchema:contextInput.shape},args=>result("package",args));
  server.registerTool("get_profile",{description:"Retrieve a scoped provisional profile.",inputSchema:contextInput.shape},args=>result("compiled",args));
  server.registerTool("get_uncertainties",{description:"Retrieve qualitative uncertainty for scoped interpretations.",inputSchema:contextInput.shape},args=>result("uncertainties",args));
  server.registerTool("get_recent_changes",{description:"Retrieve current scoped interpretations for review.",inputSchema:contextInput.shape},args=>result("changes",args));
  server.registerTool("get_open_questions",{description:"Retrieve optional exploration questions with explicit exploration permission.",inputSchema:{domains:contextInput.shape.domains,purpose:z.string().min(1)}},args=>result("questions",args));
  server.registerTool("get_submission_status", {description:"Inspect the status of your submission.",inputSchema:{id:z.string().uuid()}}, args=>result("status",args));
  server.registerTool("process_source", {description:"Process a stored source with separate analysis permission.",inputSchema:{id:z.string().uuid(),purpose:z.string().min(1)}}, args=>result("process",args));
  server.registerTool("submit_source", { description: "Store an attributed conversation for authorized processing.", inputSchema: {source:sourceInput, purpose:z.string().min(1)} }, args => result("source", args));
  server.registerTool("submit_observation", { description: "Submit attributed evidence as a proposal.", inputSchema: { observation: observationInput, purpose: z.string().min(1) } }, args => result("submit", args));
  server.registerTool("get_model_context", { description: "Retrieve scoped, evidence-linked construct interpretations.", inputSchema: contextInput.shape }, args => result("compiled", args));
  server.registerTool("get_context", { description: "Retrieve scoped, unverified personal context.", inputSchema: contextInput.shape }, args => result("context", args));
  server.registerTool("search_profile", { description: "Retrieve scoped evidence-linked constructs.", inputSchema: { domains: contextInput.shape.domains, purpose: z.string().min(1) } }, args => result("constructs", args));
  server.registerTool("request_analysis", { description: "Propose constructs from authorized observations.", inputSchema: { ids: z.array(z.string().uuid()).min(1).max(100), purpose: z.string().min(1) } }, args => result("organize", args));
  return server;
}
