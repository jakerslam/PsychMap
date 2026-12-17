import { isDeepStrictEqual } from "node:util";
import { config, Store } from "./store.js";
import { emptyState, type State } from "./core.js";
const vault=config(), store=new Store(process.env.DATABASE_URL ?? "",vault);
try {
  const result=await store.pool.query("SELECT payload FROM psychmap_state WHERE id=1");
  if (!result.rows[0]?.payload) {console.log("No legacy envelope");process.exitCode=0;}
  else {
    const old=JSON.parse(vault.open(result.rows[0].payload,"state")) as State;
    const keys=["grants","sources","observations","constructs","runs","audit","jobs"] as const;
    const subjects=new Set(keys.flatMap(k=>(old[k] ?? []).map(r=>r.subject)));
    for (const source of old.sources) if (source.kind==="conversation" && !source.domain) {
      const data=JSON.parse(vault.open(source.encrypted,source.subject)) as {domain:NonNullable<typeof source.domain>};
      source.domain=data.domain;
    }
    for (const subject of subjects) await store.transaction(subject,s=>{
      const target=s as unknown as Record<string,unknown[]>;
      for (const key of keys) {
        const incoming=(old[key] ?? []).filter(r=>r.subject===subject);
        const existing=(target[key] ??= []) as {id:string}[];
        for (const r of incoming) {
          const found=existing.find(x=>x.id===r.id);
          if (found && key==="sources" && !("domain" in found) && "domain" in r) Object.assign(found,{domain:r.domain});
          if (found && !isDeepStrictEqual(found,r)) throw new Error("Conflicting "+key+" "+r.id+" fields "+Object.keys(r).filter(k=>!isDeepStrictEqual((found as Record<string,unknown>)[k],(r as Record<string,unknown>)[k])).join(","));
          if (!found) existing.push(r);
        }
      }
    });
    console.log("Imported and transactionally checked",subjects.size,"subjects. Legacy envelope retained.");
  }
} finally {await store.pool.end();}
