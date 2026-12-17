# Security boundaries

Synthetic development only. Production startup remains disabled. Static development tokens are unsuitable for deployment. The server binds to loopback and can decrypt stored records using the environment key. AES-256-GCM uses random nonces and subject-bound associated data. This is server-side encryption. Database metadata and relational projections are visible to database operators.

Grants scope subject, app, capability, domain, purpose, expiry and maximum sensitivity. Sources default to sensitive. Owners can increase sensitivity and restrict applications and processing. Derived constructs are withheld when any supporting or contradictory source is inaccessible. Revision history is withheld from nonowners. Source classification is conservative by default and does not yet automatically classify content. Protect database backups and keys separately.

Remote inference requires explicit HTTPS configuration and opt-in. Only the owner can initiate it. Already transmitted content and previous disclosures cannot be recalled. Avoid real sensitive information. The application has no production OIDC, KMS, database RLS, immutable audit storage, key rotation, formal privacy review or retention scheduler. Database roles and deployment controls require further work.

Use a separate restored database for recovery. Preserve the matching key. Deletion does not erase backups or prior disclosures. Historical restoration must be reconciled against current deletion and consent records before use.
