import React, { useCallback, useState } from "react";
import { createRoot } from "react-dom/client";
import { Graph, type Construct } from "./Graph";
import "./style.css";
type Evidence = {sourceId:string; id:string; statement:string; source_excerpt:string; observation_type:string; context:string};
const domains=["identity","values","motivations","goals","preferences","personality","cognition","decision_making","behavior","communication","beliefs","social_relationships","experiences","competencies","environment","current_state","uncertainty"];
const tabs=["Overview","Psych Map","Evidence","Hypotheses","Profile History","Connected Apps","Activity","Developer"] as const;
function App(){
  const [token,setToken]=useState("owner-a"),[tab,setTab]=useState<string>("Overview");
  const [hypotheses,setHypotheses]=useState<{id:string;statement:string;explanation:string;alternatives:string[];status:string;evidenceIds:string[]}[]>([]);
  const [relationships,setRelationships]=useState<{id:string;sourceId:string;targetId:string;type:string}[]>([]);
  const [items,setItems]=useState<Construct[]>([]),[selected,setSelected]=useState<Construct|null>(null);
  const [evidence,setEvidence]=useState<Evidence[]>([]),[text,setText]=useState(""),[domain,setDomain]=useState("preferences");
  const [message,setMessage]=useState(""),[audit,setAudit]=useState<unknown[]>([]),[app,setApp]=useState("writer");
  const [filter,setFilter]=useState(""),[reason,setReason]=useState(""),[output,setOutput]=useState("");
  const [versions,setVersions]=useState<{id:string;label:string;active:boolean;createdAt:string}[]>([]);
  const [plans,setPlans]=useState<{id:string;status:string;operation:unknown}[]>([]);
  const [sources,setSources]=useState<{id:string;category:string;createdAt:string;sensitivity:string}[]>([]);
  const [mergeTarget,setMergeTarget]=useState("");
  const [sourceId,setSourceId]=useState("");
  const [grants,setGrants]=useState<{id:string;app:string;capabilities:string[];domains:string[];revoked:boolean;expiresAt:string}[]>([]);
  async function api(path:string,body?:unknown,method?:string){
    const res=await fetch("/v1/"+path,{method:method??(body?"POST":"GET"),headers:{authorization:"Bearer "+token,...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const data=await res.json(); if(!res.ok) throw new Error(data.error??"Request failed"); return data;
  }
  async function run(fn:()=>Promise<void>){try{setMessage("");await fn();}catch(e){setMessage(e instanceof Error?e.message:"Request failed");}}
  async function refresh(){
    const data=await api("insights/query",{domains,purpose:"workspace"});
    setItems(data.constructs);setRelationships(data.relationships);setHypotheses(data.hypotheses);
  }
  const select=useCallback((c:Construct)=>{setSelected(c);setEvidence([]);setReason("");setMergeTarget("");},[]);
  async function inspect(c:Construct){select(c);setEvidence(await api("evidence/inspect",{ids:c.evidenceIds}));}
  async function navigate(t:string){setTab(t);setSelected(null);setOutput("");await run(async()=>{if(t==="Overview"||t==="Psych Map"||t==="Hypotheses") await refresh();if(t==="Evidence") setSources(await api("sources"));
    if(t==="Profile History"){setVersions(await api("versions"));setPlans(await api("reconciliation"));}
    if(t==="Activity") setAudit(await api("audit"));if(t==="Connected Apps") setGrants(await api("grants"));});}
  const visible=items.filter(c=>(c.name+" "+c.domain).toLowerCase().includes(filter.toLowerCase()));
  return <div className="shell"><aside><h1>PsychMap</h1><small>Synthetic workspace</small><nav>{tabs.map(t=><button key={t} className={tab===t?"active":""} onClick={()=>void navigate(t)}>{t}</button>)}</nav></aside>
  <main><header><div><small>PERSONAL INTELLIGENCE</small><h2>{tab}</h2></div><label>Development identity <input value={token} onChange={e=>{setToken(e.target.value);setHypotheses([]);setRelationships([]);setItems([]);setSelected(null);setEvidence([]);setOutput("");}}/></label></header>
  {message&&<p role="status">{message}</p>}
  {tab==="Overview"&&<section><h3>Evidence-backed representation</h3><p>{items.length} proposed or reviewed constructs in the current workspace. These are interpretations, not psychometric scores.</p><button onClick={()=>void navigate("Psych Map")}>Explore map</button><button onClick={()=>void navigate("Evidence")}>Import evidence</button><button onClick={()=>void run(refresh)}>Refresh</button><button onClick={()=>void run(async()=>{setOutput(JSON.stringify(await api("exports",{purpose:"workspace",domains}),null,2));})}>Export JSON</button>{output&&<pre>{output}</pre>}</section>}
  {tab==="Psych Map"&&<><div className="toolbar"><input placeholder="Find construct or domain" value={filter} onChange={e=>setFilter(e.target.value)}/><button onClick={()=>void run(refresh)}>Refresh</button>
    <button onClick={()=>void run(async()=>{await api("analysis/synthesize",{domains:["preferences","decision_making"],purpose:"workspace"});await refresh();setMessage("Synthesis completed");})}>Synthesize</button></div>
    <Graph items={visible} relationships={relationships} onSelect={select}/><div className="map">{visible.map(c=><button key={c.id} onClick={()=>void run(()=>inspect(c))}><small>{c.domain} · {c.status}</small><strong>{c.name}</strong></button>)}</div>
    {selected&&<section><h3>{selected.name}</h3><p>{selected.description}</p><p>{selected.domain} · {selected.status}</p>
      {relationships.filter(r=>r.sourceId===selected.id||r.targetId===selected.id).map(r=><p key={r.id}>{r.type} · {items.find(c=>c.id===(r.sourceId===selected.id?r.targetId:r.sourceId))?.name}</p>)}{selected.possibleConflicts?.map(id=><button key={id} onClick={()=>void run(()=>inspect(items.find(c=>c.id===id)!))}>Possible conflict: {items.find(c=>c.id===id)?.name}</button>)}
      <button onClick={()=>void run(()=>inspect(selected))}>Inspect evidence</button><button onClick={()=>void run(async()=>{await api("evidence/inspect",{ids:selected.evidenceIds}).then((rows:Evidence[])=>setEvidence(rows));setOutput(JSON.stringify(await api("sources/"+(await api("evidence/inspect",{ids:selected.evidenceIds}))[0].sourceId),null,2));})}>Inspect original source</button>{output&&<pre>{output}</pre>}{evidence.map(e=><blockquote key={e.id}>{e.source_excerpt}<small>{e.observation_type} · {e.context}</small></blockquote>)}
      <label>Related construct <select value={mergeTarget} onChange={e=>setMergeTarget(e.target.value)}>
        <option value="">Select for merge</option>{items.filter(c=>c.id!==selected.id && c.domain===selected.domain).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <button disabled={!mergeTarget} onClick={()=>void run(async()=>{
        await api("reconciliation",{purpose:"workspace",operation:{kind:"merge",constructIds:[selected.id,mergeTarget],
          description:reason||selected.description,reason:"Owner proposed merge"}});
        setMergeTarget("");setMessage("Merge proposal saved for review");
      })}>Propose merge</button>
      <label>Revised description <textarea value={reason||selected.description} onChange={e=>setReason(e.target.value)}/></label>
      {(["confirmed","rejected","proposed"] as const).map(d=><button key={d} onClick={()=>void run(async()=>{await api("constructs/"+selected.id+"/review",{decision:d,description:reason||selected.description,reason:"Owner workspace review"});setReason("");setSelected(null);await refresh();setMessage("Revision recorded");})}>{d==="confirmed"?"Confirm":d==="rejected"?"Reject":"Save qualification"}</button>)}</section>}</>}
  {tab==="Evidence"&&<section><h3>Import a conversation</h3><p>Enter a human statement, or a JSON array of messages with id, role (human, assistant, tool), and content.</p>
    <label>Domain <select value={domain} onChange={e=>setDomain(e.target.value)}>{domains.map(d=><option key={d}>{d}</option>)}</select></label>
    <textarea value={text} onChange={e=>setText(e.target.value)} placeholder="Human statement or conversation JSON"/>
    <button disabled={!text.trim()} onClick={()=>void run(async()=>{
      const messages=text.trim().startsWith("[")?JSON.parse(text):[{id:"human-1",role:"human",content:text}];
      const r=await api("sources",{purpose:"workspace",source:{externalId:crypto.randomUUID(),domain,messages}});
      setSourceId(r.sourceId); const p=await api("sources/"+r.sourceId+"/process",{purpose:"workspace"});setMessage("Processing: "+p.processing);
      let status=p.processing;
      for(let n=0;n<60 && !["applied","failed","permission_revoked","cancelled"].includes(status);n++){
        await new Promise(resolve=>setTimeout(resolve,1000));
        status=(await api("sources/"+r.sourceId+"/status")).processing;
        setMessage("Processing: "+status);
      }
      setSources(await api("sources"));
      setText("");
    })}>Store and process</button><p>Source: {sourceId}</p></section>}
  {tab==="Evidence"&&<section><h3>Evidence library</h3><button onClick={()=>void run(async()=>setSources(await api("sources")))}>Refresh</button>
    {sources.map(s=><article key={s.id}><p>{s.category} · {s.sensitivity} · {s.createdAt}</p>
      <button onClick={()=>void run(async()=>setOutput(JSON.stringify(await api("sources/"+s.id),null,2)))}>Inspect</button>
      <button onClick={()=>void run(async()=>setOutput(JSON.stringify(await api("sources/"+s.id+"/impact"),null,2)))}>Deletion impact</button>
      <button onClick={()=>void run(async()=>{if(!window.confirm("Delete this source and dependent records?")) return;
        await api("sources/"+s.id,undefined,"DELETE");setSources(await api("sources"));setOutput("");})}>Delete</button>
    </article>)}
    {output&&<pre>{output}</pre>}</section>}
  {tab==="Profile History"&&<section><h3>Profile snapshots</h3>
    <button onClick={()=>void run(async()=>{await api("versions",{label:"Workspace snapshot"});setVersions(await api("versions"));})}>Capture snapshot</button>
    {versions.map(v=><article key={v.id}><p>{v.label} · {v.createdAt} {v.active&&"· Active"}</p>
      <button onClick={()=>void run(async()=>{await api("versions/"+v.id+"/activate",{});setVersions(await api("versions"));})}>Activate eligible snapshot</button>
      {versions[0].id!==v.id&&<button onClick={()=>void run(async()=>setOutput(JSON.stringify(await api("versions/compare",{a:v.id,b:versions[0].id}),null,2)))}>Compare with latest</button>}
    </article>)}
    {output&&<pre>{output}</pre>}
    <h3>Reconciliation proposals</h3>
    {plans.map(p=><article key={p.id}><pre>{JSON.stringify(p.operation,null,2)}</pre><p>{p.status}</p>
      {p.status==="proposed"&&[true,false].map(approve=><button key={String(approve)} onClick={()=>void run(async()=>{
        await api("reconciliation/"+p.id+"/review",{approve});setPlans(await api("reconciliation"));setVersions(await api("versions"));
      })}>{approve?"Approve":"Reject"}</button>)}</article>)}
  </section>}
  {tab==="Hypotheses"&&<section><h3>Provisional explanations</h3><button onClick={()=>void run(refresh)}>Refresh</button>
    {hypotheses.length===0&&<p>No hypotheses available.</p>}
    {hypotheses.map(h=><article key={h.id}><h4>{h.statement}</h4><p>{h.explanation} · {h.status}</p>
      {h.alternatives.map((a,n)=><p key={n}>Alternative: {a}</p>)}
      {(["under_investigation","disputed","rejected","insufficient_evidence"] as const).map(status=><button key={status} onClick={()=>void run(async()=>{
        await api("hypotheses/"+h.id+"/review",{status,reason:"Owner workspace review"});await refresh();
      })}>{status.replaceAll("_"," ")}</button>)}</article>)}</section>}
  {tab==="Connected Apps"&&<section><h3>Authorize application</h3><label>Application <input value={app} onChange={e=>setApp(e.target.value)}/></label><p>Grants read and write access to preferences for coding for 24 hours.</p>
    <button onClick={()=>void run(async()=>{const g=await api("grants",{app,capabilities:["read_observations","read_domain","submit_observations","request_analysis"],domains:["preferences"],purposes:["coding"],expiresAt:new Date(Date.now()+86400000).toISOString()});setMessage("Grant: "+g.id);setGrants(await api("grants"));})}>Grant access</button>
    {grants.map(g=><p key={g.id}>{g.app} · {g.domains.join(", ")} · {g.revoked?"Revoked":g.capabilities.join(", ")} · expires {g.expiresAt} <button disabled={g.revoked} onClick={()=>void run(async()=>{await api("grants/"+g.id,undefined,"DELETE");setGrants(await api("grants"));})}>Revoke</button></p>)}<label>Grant ID <input value={sourceId} onChange={e=>setSourceId(e.target.value)}/></label><button onClick={()=>void run(async()=>{await api("grants/"+sourceId,undefined,"DELETE");setMessage("Revoked");setGrants(await api("grants"));})}>Revoke</button></section>}
  {tab==="Activity"&&<section><button onClick={()=>void run(async()=>setAudit(await api("audit")))}>Refresh</button><pre>{JSON.stringify(audit,null,2)}</pre></section>}
  {tab==="Developer"&&<section><h3>Context and submission testing</h3><button onClick={()=>void run(async()=>setOutput(JSON.stringify(await api("context/query",{purpose:"coding",domains:["preferences"]}),null,2)))}>Query coding preferences</button>
    <button onClick={()=>void run(async()=>{await refresh();setOutput(JSON.stringify({constructs:items},null,2));})}>Inspect profile</button>
    <pre>{output||'MCP: node --import tsx src/mcp.ts\nSet PSYCHMAP_TOKEN to an authorized development identity.'}</pre></section>}
  </main></div>;
}
createRoot(document.getElementById("root")!).render(<App/>);
