import { PsychMap, Vault, emptyState } from "./core.js";
const map = new PsychMap(emptyState(), new Vault(Buffer.alloc(32, 7)));
const owner = { subject: "alice", app: "owner", owner: true };
const expiresAt = new Date(Date.now()+60000).toISOString();
map.grant(owner, { app: "writer", capabilities: ["submit_observations"], domains: ["preferences"], purposes: ["coding"], expiresAt });
const grant = map.grant(owner, { app: "reader", capabilities: ["read_observations"], domains: ["preferences"], purposes: ["coding"], expiresAt });
map.submit({ subject: "alice", app: "writer" }, { statement: "Prefers small prototypes", source_excerpt: "I prefer small prototypes", observation_type: "stated_preference", domain: "preferences", external_source_id: "synthetic-1" }, "coding");
console.log(JSON.stringify(map.context({ subject: "alice", app: "reader" }, { purpose: "coding", domains: ["preferences"] }), null, 2));
map.revoke(owner, grant.id);
try { map.context({ subject: "alice", app: "reader" }, { purpose: "coding", domains: ["preferences"] }); } catch { console.log("Revocation enforced"); }
