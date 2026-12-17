import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { Vault, emptyState, type State } from "./core.js";
export function config() {
  const key = process.env.PSYCHMAP_KEY_HEX;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw new Error("PSYCHMAP_KEY_HEX must be 64 hex characters");
  if (process.env.NODE_ENV === "production") throw new Error("Production authentication and key management are not configured");
  return new Vault(Buffer.from(key, "hex"));
}
export class Store {
  pool: pg.Pool;
  db;
  constructor(url: string, private vault: Vault) { this.pool = new pg.Pool({ connectionString: url }); this.db = drizzle(this.pool); }
  async transaction<T>(fn: (state: State) => T | Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO psychmap_state (id, payload) VALUES (1, '') ON CONFLICT DO NOTHING");
      const row = await client.query("SELECT payload FROM psychmap_state WHERE id=1 FOR UPDATE");
      const state = row.rows[0].payload ? JSON.parse(this.vault.open(row.rows[0].payload, "state")) as State : emptyState();
      const original = structuredClone(state);
      let result: T;
      try { result = await fn(state); } catch (error) {
        original.audit.push(...state.audit.slice(original.audit.length));
        await client.query("UPDATE psychmap_state SET payload=$1 WHERE id=1", [this.vault.seal(JSON.stringify(original), "state")]);
        await client.query("COMMIT"); throw error;
      }
      await client.query("UPDATE psychmap_state SET payload=$1 WHERE id=1", [this.vault.seal(JSON.stringify(state), "state")]);
      await client.query("COMMIT"); return result;
    } catch (e) { await client.query("ROLLBACK").catch(()=>{}); throw e; } finally { client.release(); }
  }
}
