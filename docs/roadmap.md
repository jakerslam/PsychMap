# Phase 2 limitations and next steps

- Normalize source, observation, grant, run, construct, revision and evidence-link storage with migrations and tenant RLS. Add durable jobs with bounded retries and interruption recovery.
- Introduce OIDC and verified application identities, scoped disclosure and per-source restrictions; independently review authorization, key management, backups and audit integrity.
- Improve reconciliation beyond exact matching: contextual contradiction links, temporal validity, reviewable graph edges and human correction replay. Add snapshot comparison and rollback.
- Add full grant listing/editing, authorized exports, richer source inspection and hypothesis management. Source deletion currently removes affected derived records; backup erasure is not guaranteed.
- Evaluate extraction on diverse synthetic conversations and compare retrieval methods with held-out scenarios. Do not infer psychological validity from unit tests.
- Add broader browser and MCP acceptance coverage and test an actual authorized local model before controlled experimentation. No clinical use or model training.
