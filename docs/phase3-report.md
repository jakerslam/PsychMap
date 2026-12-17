# Phase 3 implementation report

## Architecture and migrations

PsychMap uses encrypted subject-scoped records with relational projections and foreign keys. Migrations 002–006 add source and message, observation, construct, evidence link, relationship, grant, run and job projections, version and reconciliation records, and RLS policies. The legacy importer retains the original envelope, rejects conflicting IDs and supports repeat imports of unchanged records.

A leased worker performs inference outside the transaction and rechecks permission before persistence. Processing can retry after failure or lease expiry. Source deletion invalidates dependent records and snapshots. An invalidated active snapshot is cleared and cannot be reactivated.

The store still loads all records for one subject and rebuilds projections on relevant writes. Corrections, frameworks and policies are not fully normalized into independent tables. Incremental SQL updates remain necessary for scale.

## Intelligence and review

The extractor validates message attribution and exact excerpts and records offsets. Candidate retrieval is bounded and scoped. The deterministic organizer recognizes bounded experimentation. An optional structured-output LLM organizer can propose constructs, relationships, hypotheses and reconciliation plans. A conservative critic screens a limited set of unsupported claims.

Owner-reviewed plans support merge, split, qualification and temporal revision. Input fingerprints prevent stale approvals. Original constructs, correction sources and dependency references remain available. Snapshots support comparison and activation of unchanged eligible records. They cannot restore deleted evidence or overwrite current corrections.

Semantic entailment, independent corroboration, richer contextual retrieval, general temporal inference and cross-framework correction replay remain incomplete. The critic is a heuristic, and the optional model can still produce invalid or unsupported proposals.

## Privacy and interfaces

Source restrictions, sensitivity screening, category-scoped grants and dependency checks gate disclosure. Screening is conservative keyword detection and requires review. The optional OIDC adapter verifies signed access tokens and explicit client mappings. RLS passed tests with a non-owner, non-superuser role. The default development database role bypasses RLS. See [security](security.md) and [OIDC](oidc.md).

MCP supports scoped context packages, uncertainty, questions, profile retrieval, corrections, hypotheses and answers. The workspace supports source inspection, deletion impact, reviewed merges, snapshot comparison and activation. The mock Proxy demonstration is independent of the actual Proxy service.

## Validation

Type checking, server and web builds, 18 unit tests, the existing Playwright workflow, PostgreSQL migrations, non-owner RLS checks, concurrent submission and rollback checks, and a real MCP SDK smoke test passed. A fresh synthetic legacy migration preserved sources, corrections, grants, runs and audit records and passed a second import. The original envelope remained intact.

The local qwen2.5:0.5b extractor and organizer smoke test passed after constraining output schemas. The comparative run used five fictional histories and six variants. See [evaluation](evaluation.md) for measured results and limitations. The reviewed variant scored 0/5 on the lexical proxy. These results do not establish improved decision alignment.

## Remaining acceptance gaps

- Fully normalized incremental storage, independent retention policies and robust operational recovery.
- Live identity-provider interoperability, key rotation, managed keys, protected audit storage and independent security review.
- Stronger semantic reconciliation and critic evaluation, richer exploration and independently versioned frameworks with correction replay.
- Broader browser acceptance coverage and a live Proxy integration test.
- Larger held-out evaluations with independent scoring, uncertainty calibration and meaningful cost measurements.

Production startup remains disabled. Use synthetic data only. No clinical validity or production readiness is claimed.

## Next cycle

Prioritize incremental storage and policy enforcement, then evaluate a stronger organizer against independently scored held-out scenarios. Add provider interoperability and adversarial privacy testing before any deployment consideration.
