# Repository Guidelines (Coffer)

## Public-Repository Hygiene
This repository is **public**. Before committing or opening a PR, verify that no file contains:
- Real personal names, real email addresses, private LAN IP addresses, or real homelab/personal domains — always use synthetic placeholders (e.g., `Alex` / `Sam`, `alex@coffer.local`, `example.com`).
- Secrets, OIDC client credentials, session keys, or `.env` files (only `.env.example` with dummy values is tracked).
- Real bank exports or financial statements (`*.qif`, `*.ofx`, `*.mt940`, `*.sta`, and non-fixture `*.csv` are ignored by `.gitignore`; any future parser fixtures under `tests/fixtures/` must use synthetic data only).

## Core Technical Invariants
- **Money precision:** Store every monetary amount as integer minor units (cents) in PostgreSQL `BIGINT` (`minorUnits` helper in `src/db/schema.ts`) alongside an ISO currency code. Never use floating-point columns or float multiplication for money.
- **Database:** PostgreSQL 18 + Drizzle ORM (`drizzle/` migrations run automatically on container start via `migrate.mjs`).
- **Authentication:** Fail-closed `AUTH_MODE=oidc` default (`openid-client` + `jose` HttpOnly cookies); `AUTH_MODE=dev` routes must return `404` unless explicitly enabled.
- **Localization:** Keep `messages/nl.json` and `messages/en.json` in exact key parity (enforced by Vitest).
- **CI / Git SHA-256:** This repository uses Git's SHA-256 object format (`64`-char hashes), so workflows must use `actions/checkout@v6` or newer.

## Releases
- At each phase sign-off (after PR merge and homelab verification), cut an annotated semver git tag (`git tag -a vX.Y.Z -m "..."`) on `main` and publish a matching GitHub Release (e.g., `v0.1.0` for Phase 0, `v0.2.0` for Phase 1, ..., `v1.0.0` for daily replacement).

## Verification
Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and (when changing Docker/UI/DB flows) `pnpm build`, `pnpm test:e2e`, and `docker build`.
