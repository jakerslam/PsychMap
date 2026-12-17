# Architecture

The core owns deterministic authorization and evidence operations. REST and MCP invoke the same core. Subject and application identity come from the development authentication adapter, never tool arguments. Source envelopes are encrypted separately and retained alongside proposed observations; repeated external source IDs must match the original content. Context returns attributed proposals, not raw transcripts.

The initial store uses PostgreSQL with Drizzle initialized for future typed tables; a single encrypted state row is locked transactionally. This is a prototype limitation, not a scalable data model. Split into versioned source, observation, grant, audit and derived tables with row-level security before multi-user deployment.

Next: source-specific locators and speaker attribution, validated extraction with mock and explicitly authorized provider, constructs and corrections, versioned snapshots, deletion dependency tracking, web workspace, OpenAPI and SDK, then OIDC and production security review. Proxy integration should use scoped REST/MCP context, not shared databases. No model training is implemented.
