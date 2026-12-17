import type { Identity } from "./core.js";
export function authenticate(token: string | undefined): Identity {
  if (process.env.NODE_ENV === "production") throw new Error("OIDC authentication required");
  const identities = JSON.parse(process.env.PSYCHMAP_DEV_IDENTITIES ?? "{}") as Record<string, { subject: string; app: string }>;
  const entry = token && Object.hasOwn(identities, token) ? identities[token] : undefined;
  if (!entry?.subject || !entry.app) throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });
  return { subject: entry.subject, app: entry.app, owner: entry.app === "owner" };
}
