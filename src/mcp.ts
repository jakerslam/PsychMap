import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcp } from "./tools.js";
const server = createMcp(async (op, args) => {
  const response = await fetch(`http://127.0.0.1:3100/v1/${op === "submit" ? "observations" : "context/query"}`, {
    method: "POST", headers: { authorization: `Bearer ${process.env.PSYCHMAP_TOKEN ?? ""}`, "content-type": "application/json" }, body: JSON.stringify(args)
  });
  if (!response.ok) throw new Error("Request denied");
  return response.json();
});
await server.connect(new StdioServerTransport());
