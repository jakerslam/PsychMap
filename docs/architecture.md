# Architecture

The core authorization service is shared by REST and MCP. Identity is derived from a development bearer adapter, not request subject IDs. Grants independently scope capability, subject, application, domain, purpose and expiry.

Sources are encrypted with AES-256-GCM and retained separately from observations and constructs. Conversation messages preserve roles and IDs. Extractors return validated observations with exact source excerpts; only human-role messages qualify. Mock extraction is deterministic; the optional OpenAI-compatible adapter requires explicit configuration. Extraction is not proof of the truth of a self-report.

The starter domain list is an engineering taxonomy, not a validated psychometric framework. The organizer builds provisional constructs referencing observation IDs. It reuses exact matches within a domain, type and context. Owner review records an encrypted correction source and prior description; reprocessing conservatively preserves reviewed constructs. Deleting a source removes dependent observations and entire affected constructs and runs.

The React workspace uses Cytoscape for focused domain/construct visualization. MCP and REST share the same core services. Context compilation checks domain scope and verifies every linked observation is in scope before returning a construct. The original observation context endpoint is separate and requires its own capability.

PostgreSQL holds one encrypted state row, locked for each transaction. Drizzle is initialized but normalized relational tables and RLS are not yet implemented. This makes the prototype easy to inspect but serializes all writes and is unsuitable for scale. Processing currently runs in the transaction; external inference can hold the lock up to its timeout. Move to durable jobs and normalized tables before expanding use.
