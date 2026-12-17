# Architecture

PsychMap remains an independent TypeScript service. REST and MCP share the PsychMap authorization and evidence services. The React workspace is a development client.

## Persistence

Migrations 001–004 retain the original encrypted envelope and introduce subject-scoped records with relational projections for sources, messages, observations, constructs, evidence links, relationships, grants, runs and jobs. Foreign keys enforce subject ownership on the projected evidence graph. Payloads remain encrypted per record. The store currently loads a subject's records and rebuilds projections on writes. This removes the global lock but still serializes writes per subject and needs incremental SQL queries and fuller normalization before scale.

Run migrations, then run `node --env-file=.env --import tsx src/import-legacy.ts` with the original key. Import is transactional per subject and rejects conflicting IDs. It retains the original envelope. Stop old writers before migration. Back up the database and key separately first. Validate counts, source decryption and evidence links in a restored copy. If import fails, preserve both stores, investigate conflicts, and restore a backup into a separate database for recovery. Do not switch back to an older snapshot without accounting for subsequent writes. Imported conversation domains are backfilled from encrypted sources.

## Processing

Submission persists sources. An authorized process request enqueues a durable job. Server workers claim leases, recheck permissions, extract outside the database transaction and recheck before applying results. Failed attempts retry up to three times. Expired leases can be reclaimed. Deletion cancels pending jobs. External inference already transmitted cannot be recalled.

## Intelligence

The extraction adapter validates speaker references and exact excerpts and records offsets. These checks cannot establish semantic entailment. The synthesis endpoint retrieves a bounded authorized set and proposes operations using deterministic rules or an optional OpenAI-compatible model. Operations are validated against current subject, domain and evidence references. The initial rule recognizes bounded experimentation and is deliberately narrow. Proposed relationships and hypotheses remain provisional. Qualifications are stored as hypotheses for review. The operation layer does not yet implement merge, split or temporal revision.

The source vault remains separate from derived records. Rejected constructs block conservative reprocessing of their evidence. Source deletion invalidates affected constructs, relationships, hypotheses and runs. Full versioned snapshots, deletion-aware rollback and independent correction replay remain future work.

## Review and versions

Owner-reviewed reconciliation plans support merge, split, qualification and temporal revision. Plans fingerprint their inputs and refuse stale approval. Original constructs and correction evidence remain addressable, and descendants retain dependency references. The optional model can propose plans for review. The critic rejects a small set of unsupported claim forms and records rejected proposals.

Snapshots capture a representation for comparison. Activation selects eligible live construct IDs and refuses changed or deleted evidence. It never overwrites current corrections. Deletion invalidates affected snapshots and clears an affected active selection. Historical restoration of changed interpretations requires a new reviewed candidate.

Migrations 005–006 add record kinds and row policies. The current store still loads records per subject and rebuilds projections when relevant records change. It needs incremental relational updates for scale.
