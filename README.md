# PsychMap

An independent, synthetic-only evidence-backed personal modeling workspace. Original sources, attributed observations and provisional constructs remain distinct. This is an experimental engineering model, not a psychological assessment or clinical system.

## Run locally

Requires Node 24, pnpm and Docker Compose.

1. `pnpm install`
2. Copy `.env.example` to `.env` if it does not exist. Set `PSYCHMAP_KEY_HEX` to a private `openssl rand -hex 32` value. Never commit it.
3. `docker compose up -d`
4. `node --env-file=.env --import tsx src/migrate.ts`
5. `node --env-file=.env --import tsx src/server.ts`
6. In another terminal run `pnpm web` and open the printed local URL.

Use the synthetic owner identity from the example environment. Import a human statement or a JSON array of `{id,role,content}` messages in Evidence. Inspect the resulting graph, select a construct, inspect evidence and record a correction. Development identities are not production authentication.

## Processing

The default deterministic extractor only copies explicit human messages. To try a trusted OpenAI-compatible local endpoint, set `PSYCHMAP_MODEL_URL` (API base, e.g. `http://localhost:11434/v1`) and `PSYCHMAP_MODEL` in the server environment. An optional `PSYCHMAP_MODEL_KEY` supplies a bearer key. Remote HTTPS inference additionally requires `PSYCHMAP_ALLOW_EXTERNAL_INFERENCE=true`; only the owner may initiate external processing. Use synthetic material only. Model output is schema-validated and excerpts must match a human message. The organizer is deterministic and proposals are not validated psychological facts.

## MCP

Start the API first. Configure a client with command `node`, args `["--import","tsx","src/mcp.ts"]`, working directory this repository, and `PSYCHMAP_TOKEN` set to a development identity. Alternatively POST to `/mcp` with a bearer identity for Streamable HTTP. The bridge uses `PSYCHMAP_URL` (default loopback port 3100).

Grant applications access via owner-authenticated POST `/v1/grants`, for example:

```json
{"app":"writer","capabilities":["submit_observations","request_analysis"],"domains":["preferences"],"purposes":["coding"],"expiresAt":"2099-01-01T00:00:00Z"}
```

Grant a different reader `read_domain` for the same purpose and domain. Call `submit_observation` with an observation and purpose; when analysis is authorized it creates a proposal immediately. Call `get_model_context` with purpose, domains and optional query. `submit_source` stores a conversation; `process_source` requires analysis permission. `get_submission_status` checks a receipt. Other tools include `get_context`, `search_profile`, and `request_analysis`. Revoke via DELETE `/v1/grants/:id`. See [integration guide](docs/integration.md).

## Checks

`pnpm test`, `pnpm typecheck`, `pnpm build`, `pnpm build:web`. With the database migrated and browser installed, run `pnpm exec playwright test` (install Chromium with `pnpm exec playwright install chromium`). `pnpm demo` runs the original in-memory grant demo.

## Limitations

The encrypted PostgreSQL state is still a single transactionally locked envelope, not a normalized multi-tenant production database. Analysis currently runs synchronously; no durable job queue or automatic recovery worker exists. Constructs have basic revision records and conservative deletion, not a full dependency graph or snapshot rollback. OIDC, production key management, full grant administration, structured export and a complete security review remain outstanding. Production startup is disabled. Do not use real sensitive or clinical information.

See [architecture](docs/architecture.md), [security](docs/security.md), and [roadmap](docs/roadmap.md).

## Phase 3 development

After applying migrations, import an existing envelope with `node --env-file=.env --import tsx src/import-legacy.ts` while old writers are stopped. Keep a backup and the original key. See [architecture](docs/architecture.md), [security](docs/security.md), and the [implementation report](docs/phase3-report.md).

Processing is queued and handled by the server worker. Use the Psych Map synthesis button for the initial deterministic synthesis. See [evaluation](docs/evaluation.md) and [future record boundaries](docs/clinical-boundaries.md).
