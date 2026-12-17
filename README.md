# PsychMap

A standalone, privacy-oriented prototype for attributed personal evidence and scoped agent context. Not a clinical or production-ready system. Use synthetic data only.

## Local setup

Requires Node 24, pnpm and Docker.

1. Run `pnpm install` and `cp .env.example .env`.
2. Set PSYCHMAP_KEY_HEX in .env to the output of `openssl rand -hex 32`. Keep the key private.
3. Run `docker compose up -d`.
4. Run `node --env-file=.env --import tsx src/migrate.ts`.
5. Run `node --env-file=.env --import tsx src/server.ts` (loopback port 3100).
6. Run `pnpm demo` for an isolated in-memory synthetic demonstration.
7. Run `pnpm test`, `pnpm typecheck`, and `pnpm build`.

## MCP

Start the server first. Configure an MCP client with command `node`, arguments `--import`, `tsx`, `src/mcp.ts`, working directory this repository, and environment variable PSYCHMAP_TOKEN set to a development identity (e.g. writer or reader). The stdio bridge calls the local REST server. Grant the application access first with POST /v1/grants using the owner token. Remote Streamable HTTP is at POST /mcp with a Bearer token. Tools: submit_observation and get_context.

## Example grant

Use Authorization: Bearer owner-a with POST /v1/grants:
```json
{"app":"writer","capabilities":["submit_observations"],"domains":["preferences"],"purposes":["coding"],"expiresAt":"2099-01-01T00:00:00Z"}
```
POST /v1/observations with a body containing observation and purpose. POST /v1/context/query with purpose, domains, query and max_items. Grant read_observations separately to readers. DELETE /v1/grants/:id revokes access.

## Status

This is a bounded prototype, not the full V0 specification. It supports attributed direct observation submissions, encrypted source envelopes, scoped grants, idempotency by external source ID, context retrieval, revocation and audit events. It does not yet provide a web workspace, conversation extraction, LLM integration, OIDC, production key management, normalized database tables, full deletion/export, or a full OpenAPI/SDK surface. Development bearer identities are not secure authentication. Production startup is disabled. Do not use real personal or clinical data.

See docs/architecture.md and docs/security.md for boundaries and the roadmap.
