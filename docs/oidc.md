# OIDC development adapter

The optional adapter verifies signed access tokens using the issuer's configured JWKS, issuer, audience, expiry, issued-at and an explicit subject/client mapping. It accepts RS256 and ES256 tokens with `typ=at+jwt` or `token_use=access`. Client identity comes from `client_id` or `azp`. Configure a provider that supplies these claims. Never map an application client to the owner identity.

Set `PSYCHMAP_AUTH_MODE=oidc`, `PSYCHMAP_OIDC_ISSUER`, `PSYCHMAP_OIDC_AUDIENCE`, `PSYCHMAP_OIDC_JWKS_URL` and `PSYCHMAP_OIDC_IDENTITIES`. The last is a JSON array of mappings with tokenSubject, clientId, subject, app and owner. Owner mappings must use app `owner` and be restricted to verified human clients. Example synthetic mapping

```json
[{"tokenSubject":"fictional-user","clientId":"workspace","subject":"fictional","app":"owner","owner":true}]
```

For MCP discovery, configure `PSYCHMAP_PUBLIC_RESOURCE_URL` to the HTTPS resource origin and use the audience as the resource identifier. The protected-resource metadata points clients to the external authorization server. Configure that provider for appropriate OAuth authorization, PKCE and audience-restricted tokens. PsychMap does not issue tokens or perform client registration.

Production startup remains disabled. Provider interoperability, consent UI, role administration, token revocation strategy and independent security review remain necessary. The adapter has signed-token unit tests and has not been certified against a live identity provider.
