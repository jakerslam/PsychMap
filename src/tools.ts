import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { observationInput, contextInput } from "./core.js";
export function createMcp(run: (op: string, args: Record<string, unknown>) => Promise<unknown>) {
  const server = new McpServer({ name: "psychmap", version: "0.1.0" });
  const result = async (op: string, args: Record<string, unknown>) => {
    try { return { content: [{ type: "text" as const, text: JSON.stringify(await run(op, args)) }] }; }
    catch { return { isError: true, content: [{ type: "text" as const, text: "Request denied or invalid" }] }; }
  };
  server.registerTool("submit_observation", { description: "Submit attributed evidence as a proposal.", inputSchema: { observation: observationInput, purpose: z.string().min(1) } }, args => result("submit", args));
  server.registerTool("get_context", { description: "Retrieve scoped, unverified personal context.", inputSchema: contextInput.shape }, args => result("context", args));
  return server;
}
