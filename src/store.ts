import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema.js";
import { Vault, emptyState, type State } from "./core.js";
export function config() {
  const key = process.env.PSYCHMAP_KEY_HEX;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw new Error("PSYCHMAP_KEY_HEX must be 64 hex characters");
  if (process.env.NODE_ENV === "production") throw new Error("Production authentication and key management are not configured");
  return new Vault(Buffer.from(key, "hex"));
}
const collections = {grant:"grants",source:"sources",observation:"observations",construct:"constructs",run:"runs",audit:"audit",job:"jobs",relationship:"relationships",hypothesis:"hypotheses",plan:"plans",version:"versions"} as const;
type Kind = keyof typeof collections;
type Row = {id:string; subject:string};
function rows(state:State): {kind:Kind; row:Row}[] {
  return (Object.entries(collections) as [Kind,typeof collections[Kind]][]).flatMap(([kind,key])=>
    ((state[key] ?? []) as Row[]).map(row=>({kind,row})));
}
export class Store {
  pool: pg.Pool;
  db;
  constructor(url: string, private vault: Vault) {
    this.pool = new pg.Pool({ connectionString: url }); this.db = drizzle(this.pool,{schema});
  }
  async transaction<T>(subject:string, fn: (state: State) => T | Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('psychmap.subject',$1,true)",[subject]);
      await client.query("INSERT INTO pm_subjects(id) VALUES($1) ON CONFLICT DO NOTHING",[subject]);
      await client.query("SELECT id FROM pm_subjects WHERE id=$1 FOR UPDATE",[subject]);
      const result = await client.query("SELECT kind,id,payload FROM pm_records WHERE subject_id=$1",[subject]);
      const state=emptyState();
      for (const r of result.rows) {
        const key=collections[r.kind as Kind];
        if (!key) throw new Error("Unknown record kind");
        const list=(state[key] ??= [] as never) as unknown[];
        list.push(JSON.parse(this.vault.open(r.payload,subject)));
      }
      const original=new Map(rows(state).map(({kind,row})=>[kind+":"+row.id,JSON.stringify(row)]));
      let value:T;
      try { value=await fn(state); } catch(error) {
        // Preserve denial audit events without persisting partial changes.
        const oldIds=new Set([...original.keys()]);
        for (const a of state.audit) if (!oldIds.has("audit:"+a.id) && a.subject===subject)
          await client.query("INSERT INTO pm_records VALUES($1,'audit',$2,$3)",[subject,a.id,this.vault.seal(JSON.stringify(a),subject)]);
        await client.query("COMMIT"); throw error;
      }
      const current=rows(state);
      if (current.some(({row})=>row.subject!==subject)) throw new Error("Cross-subject write");
      const keys=new Set(current.map(({kind,row})=>kind+":"+row.id));
      const projectedKinds=new Set<Kind>(["source","observation","construct","relationship","grant","run","job"]);
      const projectionChanged=current.some(({kind,row})=>projectedKinds.has(kind) && original.get(kind+":"+row.id)!==JSON.stringify(row)) ||
        [...original.keys()].some(key=>projectedKinds.has(key.split(":")[0] as Kind) && !keys.has(key));
      // Rebuild projections only when their underlying records changed.
      if (projectionChanged) {
      await client.query("DELETE FROM pm_grants WHERE subject_id=$1",[subject]);
      await client.query("DELETE FROM pm_runs WHERE subject_id=$1",[subject]);
      await client.query("DELETE FROM pm_relationships WHERE subject_id=$1",[subject]);
      await client.query("DELETE FROM pm_evidence_links WHERE subject_id=$1",[subject]);
      await client.query("DELETE FROM pm_observations WHERE subject_id=$1",[subject]);
      await client.query("DELETE FROM pm_constructs WHERE subject_id=$1",[subject]);
      await client.query("DELETE FROM pm_sources WHERE subject_id=$1",[subject]);
      }
      for (const key of original.keys()) if (!keys.has(key)) {
        const split=key.indexOf(":");
        await client.query("DELETE FROM pm_records WHERE subject_id=$1 AND kind=$2 AND id=$3",[subject,key.slice(0,split),key.slice(split+1)]);
      }
      for (const {kind,row} of current) {
        const json=JSON.stringify(row);
        if (original.get(kind+":"+row.id)!==json)
          await client.query("INSERT INTO pm_records VALUES($1,$2,$3,$4) ON CONFLICT(subject_id,kind,id) DO UPDATE SET payload=excluded.payload",
            [subject,kind,row.id,this.vault.seal(json,subject)]);
      }
      if (projectionChanged) {
      for (const s of state.sources) await client.query("INSERT INTO pm_sources VALUES($1,$2,$3,$4)",[subject,s.id,s.externalId,s.app]);
      for (const source of state.sources) if (source.kind==="conversation") {
        const data=JSON.parse(this.vault.open(source.encrypted,subject)) as {messages:{id:string;role:string}[]};
        for (const [position,m] of data.messages.entries()) await client.query("INSERT INTO pm_messages VALUES($1,$2,$3,$4,$5)",[subject,source.id,m.id,position,m.role]);
      }
      for (const g of state.grants) await client.query("INSERT INTO pm_grants VALUES($1,$2,$3,$4,$5)",[subject,g.id,g.app,g.expiresAt,g.revoked]);
      for (const r of state.runs ?? []) await client.query("INSERT INTO pm_runs VALUES($1,$2,$3,$4)",[subject,r.id,r.engine,r.version]);
      for (const o of state.observations) await client.query("INSERT INTO pm_observations VALUES($1,$2,$3,$4)",[subject,o.id,o.sourceId,o.domain]);
      for (const c of state.constructs ?? []) await client.query("INSERT INTO pm_constructs VALUES($1,$2,$3)",[subject,c.id,c.domain]);
      for (const c of state.constructs ?? []) for (const id of new Set([...c.evidenceIds,...(c.dependencyIds ?? []),...(c.links ?? []).map(l=>l.observationId)]))
        await client.query("INSERT INTO pm_evidence_links VALUES($1,$2,$3)",[subject,c.id,id]);
      for (const r of state.relationships ?? []) await client.query("INSERT INTO pm_relationships VALUES($1,$2,$3,$4)",[subject,r.id,r.sourceId,r.targetId]);
      await client.query("DELETE FROM pm_jobs WHERE subject_id=$1",[subject]);
      for (const j of state.jobs ?? []) await client.query("INSERT INTO pm_jobs(subject_id,id,status,available_at) VALUES($1,$2,$3,$4)",
        [subject,j.id,j.status,new Date(j.leaseUntil ?? 0)]);
      }
      await client.query("COMMIT"); return value;
    } catch(e) { await client.query("ROLLBACK").catch(()=>{}); throw e; } finally { client.release(); }
  }
}
