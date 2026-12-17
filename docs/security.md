# Security boundaries

Development only. The server binds to loopback and refuses production mode. Static bearer tokens in environment variables are not suitable for deployment. Replace with OIDC, verified application identities, short-lived tokens and per-request grant checks before remote use.

AES-256-GCM uses a random nonce and subject-bound associated data for source envelopes; the database state is additionally encrypted. The single environment key is a development mechanism, not a KMS. The server can decrypt data. Protect the key separately from database backups; losing it makes records unreadable. Database backups and transport require independent encryption and access controls in deployment. Do not commit secrets or real profiles.

Grants are subject, app, capability, purpose, domain and expiry scoped. Revocation blocks subsequent requests, not copies already disclosed. Audit events omit plaintext. The prototype has no tamper-resistant audit store, key rotation, retention scheduler, deletion cascade, source sensitivity policy, or clinical certification. These are required before sensitive data processing. Never send real data to external inference without separate consent.

Backup locally with pg_dump using DATABASE_URL; restore into a separate PostgreSQL database using pg_restore for custom-format backups. Retain the matching key securely and test restoration. Erasure from backups and external recipients cannot be guaranteed.
