import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcp } from "../src/tools.js";
import { PsychMap, Vault, emptyState } from "../src/core.js";
describe("MCP interoperability",()=>{
  it("propagates an authorized submission to a separately scoped reader",async()=>{
    const map=new PsychMap(emptyState(),new Vault(Buffer.alloc(32,8)));
    const owner={subject:"synthetic",app:"owner",owner:true};
    const expiry=new Date(Date.now()+60000).toISOString();
    map.grant(owner,{app:"writer",capabilities:["submit_observations","request_analysis"],domains:["preferences"],purposes:["coding"],expiresAt:expiry});
    const grant=map.grant(owner,{app:"reader",capabilities:["read_domain"],domains:["preferences"],purposes:["coding"],expiresAt:expiry});
    const writer={subject:"synthetic",app:"writer"},reader={subject:"synthetic",app:"reader"};
    const server=createMcp(async(op,args)=>{
      if(op==="submit"){
        const r=map.submit(writer,args.observation,String(args.purpose));
        return {...r,run:await map.organizeSubmission(writer,r.id,String(args.purpose))};
      }
      if(op==="compiled") return map.modelContext(reader,args);
      throw new Error("Denied");
    });
    const client=new Client({name:"synthetic-test",version:"1"});
    const [a,b]=InMemoryTransport.createLinkedPair();
    await server.connect(b);await client.connect(a);
    const submitted=await client.callTool({name:"submit_observation",arguments:{purpose:"coding",observation:{
      statement:"Prefers reversible experiments",source_excerpt:"I prefer reversible experiments",observation_type:"stated_preference",domain:"preferences",external_source_id:"mcp-1"
    }}});
    expect(submitted.isError).not.toBe(true);
    const args={purpose:"coding",domains:["preferences"],query:"",max_items:12};
    const result=await client.callTool({name:"get_model_context",arguments:args});
    expect(JSON.stringify(result)).toContain("Prefers reversible experiments");
    map.revoke(owner,grant.id);
    expect((await client.callTool({name:"get_model_context",arguments:args})).isError).toBe(true);
    await client.close();await server.close();
  });
});
