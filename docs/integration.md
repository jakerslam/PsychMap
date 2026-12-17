# Agent integration

Use the stdio configuration in the README or authenticated POST /mcp. Treat tool responses as sensitive and never log them by default. Request only the capabilities, domains and purposes actually needed.

Retrieve `get_model_context` before work where personal preferences are relevant. Returned constructs are interpretations; respect review status and uncertainty. Submit only useful, attributed human statements with a stable external_source_id. Never label autonomous agent behavior as human endorsement. Submit a source only with explicit permission. Use request_analysis or process_source only with a separate analysis grant. A write-only submission is stored but not automatically analyzed.

For Proxy, supply the returned JSON as contextual input, not execution authority. Preserve the distinction between human statements and autonomous Proxy output. Do not ingest uncorrected Proxy messages as preferences. Revoked or expired grants must cause clients to stop using the service; revocation cannot recall prior disclosures.

Example REST query: POST /v1/context/compiled with bearer identity and JSON `{"purpose":"coding","domains":["preferences"],"query":"prototypes","max_items":8}`. This requires read_domain. The older /v1/context/query requires read_observations. Owner review and source deletion are local workspace operations.
