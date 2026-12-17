# Decisions and roadmap

Use a modular TypeScript monolith, Fastify, PostgreSQL, Zod and the official MCP SDK. Prefer maintained libraries over custom protocol or cryptography. Current dependencies retain their upstream licenses; review transitive dependencies before distribution. No graph database, queue, or model training service is needed yet.

Research: compare evidence retrieval, static profiles and scoped context using held-out synthetic decisions. Record predictions before answers, evaluate fidelity and calibration, and do not interpret synthetic results as psychometric validation. Future personalized models require separate training consent, versioning and deletion policies.
