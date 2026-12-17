import { describe, expect, it } from "vitest";
import { PsychMap, Vault, emptyState } from "../src/core.js";
const owner = { subject: "alice", app: "owner", owner: true };
const writer = { subject: "alice", app: "writer" };
const reader = { subject: "alice", app: "reader" };
const observation = { statement: "Prefers small prototypes", source_excerpt: "I prefer small prototypes", observation_type: "stated_preference", domain: "preferences", context: "software", external_source_id: "message-1" };
const query = { purpose: "coding", domains: ["preferences"], query: "", max_items: 12 };
function setup() {
  const map = new PsychMap(emptyState(), new Vault(Buffer.alloc(32, 7)));
  for (const [app, cap] of [["writer","submit_observations"],["reader","read_observations"]]) map.grant(owner, {
    app, capabilities: [cap], domains: ["preferences"], purposes: ["coding"], expiresAt: new Date(Date.now()+60000).toISOString()
  });
  return map;
}
describe("scoped evidence", () => {
  it("isolates write and read, deduplicates and revokes", () => {
    const map = setup();
    const receipt = map.submit(writer, observation, "coding");
    expect(map.submit(writer, observation, "coding")).toMatchObject({ id: receipt.id, duplicate: true });
    expect(() => map.context(writer, query)).toThrow();
    expect(() => map.submit(reader, observation, "coding")).toThrow();
    expect(map.context(reader, query)).toHaveLength(1);
    map.revoke(owner, map.state.grants.find(g => g.app === "reader")!.id);
    expect(() => map.context(reader, query)).toThrow();
  });
  it("rejects other subjects, domains and purposes", () => {
    const map = setup();
    expect(() => map.context({ subject: "bob", app: "reader" }, query)).toThrow();
    expect(() => map.context(reader, { ...query, domains: ["experiences"] })).toThrow();
    expect(() => map.submit(writer, observation, "advertising")).toThrow();
  });
  it("authenticates encrypted data and rejects tampering", () => {
    const vault = new Vault(Buffer.alloc(32, 7));
    const sealed = vault.seal("private", "alice");
    expect(vault.open(sealed, "alice")).toBe("private");
    expect(() => vault.open(sealed, "bob")).toThrow();
  });
});
