import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const port=3199, base="http://127.0.0.1:"+port, subject="synthetic-smoke-"+randomUUID();
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to a disposable migrated database");
const child=spawn(process.execPath,["--import","tsx","src/server.ts"],{stdio:"inherit",env:{...process.env,PORT:String(port),
  PSYCHMAP_KEY_HEX:randomBytes(32).toString("hex"),PSYCHMAP_MODEL_URL:"",PSYCHMAP_MODEL:"",
  PSYCHMAP_DEV_IDENTITIES:JSON.stringify({own:{subject,app:"owner"},write:{subject,app:"writer"},read:{subject,app:"reader"}})}});
const clients:Client[]=[];
async function connect(token:string) {
  const client=new Client({name:"phase3-smoke",version:"1"});
  await client.connect(new StreamableHTTPClientTransport(new URL(base+"/mcp"),{requestInit:{headers:{authorization:"Bearer "+token}}}));
  clients.push(client);return client;
}
async function owner(path:string,method:string,body?:unknown) {
  const r=await fetch(base+"/v1/"+path,{method,headers:{authorization:"Bearer own",...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  assert.equal(r.ok,true);return r.json() as Promise<{id:string}>;
}
try {
  let ready=false;
  for(let n=0;n<100;n++){try{ready=(await fetch(base+"/health")).ok;if(ready)break;}catch{} await new Promise(r=>setTimeout(r,100));}
  assert(ready,"server did not start");
  const expiresAt=new Date(Date.now()+600000).toISOString();
  const grant=await owner("grants","POST",{app:"writer",capabilities:["submit_sources","submit_observations","request_analysis"],domains:["preferences"],purposes:["coding"],expiresAt});
  await owner("grants","POST",{app:"reader",capabilities:["read_domain"],domains:["preferences"],purposes:["coding"],expiresAt});
  const writer=await connect("write"), reader=await connect("read");
  assert((await writer.listTools()).tools.some(t=>t.name==="submit_source"));
  function unpack(r:Awaited<ReturnType<Client["callTool"]>>) {
    assert(!r.isError,JSON.stringify(r));return JSON.parse((r.content as {text:string}[])[0].text);
  }
  const receipt=unpack(await writer.callTool({name:"submit_source",arguments:{purpose:"coding",source:{externalId:"chat",domain:"preferences",messages:[{id:"1",role:"human",content:"I prefer small prototypes."}]}}}));
  unpack(await writer.callTool({name:"process_source",arguments:{id:receipt.sourceId,purpose:"coding"} }));
  let status="";
  for(let n=0;n<100;n++){
    status=unpack(await writer.callTool({name:"get_submission_status",arguments:{id:receipt.sourceId}})).processing;
    if(status==="applied") break;
    await new Promise(r=>setTimeout(r,150));
  }
  assert.equal(status,"applied");
  assert((await writer.callTool({name:"get_model_context",arguments:{purpose:"coding",domains:["preferences"]}})).isError);
  assert(unpack(await reader.callTool({name:"get_model_context",arguments:{purpose:"coding",domains:["preferences"]}})).length>0);
  unpack(await writer.callTool({name:"submit_observation",arguments:{purpose:"coding",observation:{statement:"Prefers tests",source_excerpt:"I prefer tests",observation_type:"stated_preference",domain:"preferences",external_source_id:"test"}}}));
  await owner("grants/"+grant.id,"DELETE");
  assert((await writer.callTool({name:"get_submission_status",arguments:{id:receipt.sourceId}})).isError);
  assert((await writer.callTool({name:"process_source",arguments:{id:receipt.sourceId,purpose:"coding"}})).isError);
  console.log("MCP smoke passed");
} finally {for(const c of clients) await c.close();child.kill("SIGTERM");}
