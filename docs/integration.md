# Agent integration

Use authenticated MCP over POST /mcp or the stdio bridge in the README. Grant each application only the domains, purposes and capabilities it needs. Request read and write permissions independently. Owners can revoke grants through DELETE /v1/grants/:id.

At the start of a relevant interaction, call get_model_context with a narrow purpose, domains, query and item limit. Treat results as provisional context. During conversation, submit durable, attributed human statements only when useful and authorized. Preserve exact excerpts and context. Use submit_source for attributed messages and process_source with a separate analysis grant. Poll get_submission_status for completion. Do not treat assistant responses as human endorsement.

When uncertain, ask the individual or retain a provisional hypothesis. Human corrections should enter the owner review workflow. Never bypass denied access or submit sensitive material without approval.

For Proxy, use the returned context as input without expanding execution authority. A human correction can be submitted as attributed evidence when authorized. Retrieve context again after processing and owner review. Uncorrected Proxy output is not evidence of the human's preferences.

## Reusable agent instruction

Retrieve narrowly scoped PsychMap context only when relevant and authorized. Treat interpretations as uncertain. Ask for clarification when context is insufficient. Submit useful human statements with their exact attribution and purpose. Respect refusals, restrictions and revocation. Never infer endorsement from your own output.

## Example

POST /v1/context/compiled with a bearer token and JSON:
`{"purpose":"coding","domains":["preferences"],"query":"prototypes","max_items":8}`.

For synthesis, the owner or an app with request_analysis, read_observations and read_domain can POST /v1/analysis/synthesize with domains and purpose. The default provider uses narrow deterministic rules. The optional llm provider requires owner access and configured model credentials. Inspect results via POST /v1/insights/query.

## Additional contracts

Use get_context_package for a structured package separating confirmed and provisional interpretations. get_uncertainties returns qualitative limits. get_open_questions requires the explore capability in addition to read_domain. submit_correction requires propose_corrections and submit_observations and records an unverified report for owner review. submit_hypothesis requires propose_hypotheses and read_observations. submit_answer uses the ordinary observation submission permission.

The mock Proxy flow is runnable with `pnpm exec tsx scripts/phase3-demo.ts`. Proxy remains independent. Its private drafts and owner steering should remain in [Proxy](https://github.com/jakerslam/Proxy-Hybrid-Agent). Submit only authorized human feedback to PsychMap.
