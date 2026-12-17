import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcp } from "./tools.js";
const server = createMcp(async (op, args) => {
  const route: Record<string,string> = {package:"context/package",correction:"corrections",hypothesis:"hypotheses",answer:"observations",uncertainties:"context/uncertainties",changes:"context/changes",questions:"context/questions",submit:"observations", source:"sources", context:"context/query", compiled:"context/compiled", constructs:"constructs/query", organize:"analysis"};
  if (!route[op] && op!=="status" && op!=="process") throw new Error("Unknown operation");
  const base=process.env.PSYCHMAP_URL ?? "http://127.0.0.1:3100";
  if (op==="status" || op==="process") {
    const path=base+"/v1/sources/"+String(args.id)+(op==="status"?"/status":"/process");
    const r=await fetch(path,{method:op==="status"?"GET":"POST",headers:{authorization:"Bearer "+(process.env.PSYCHMAP_TOKEN ?? ""),"content-type":"application/json"},...(op==="process"?{body:JSON.stringify({purpose:args.purpose})}:{})});
    if (!r.ok) throw new Error("Request denied"); return r.json();
  }
  const response = await fetch((process.env.PSYCHMAP_URL ?? "http://127.0.0.1:3100") + "/v1/" + route[op], {
    method:"POST", headers:{authorization:"Bearer " + (process.env.PSYCHMAP_TOKEN ?? ""), "content-type":"application/json"}, body:JSON.stringify(args)
  });
  if (!response.ok) throw new Error("Request denied");
  return response.json();
});
await server.connect(new StdioServerTransport());
