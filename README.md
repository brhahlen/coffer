# Coffer

A self-hosted personal and household finance application — designed as a private replacement for **Quicken Deluxe** and **Wallos**.

## Key Features (Roadmap)

* **Shared Workspaces (Books):** Separate *Personal*, *Shared Household*, and future *Kids* ledgers under one Authentik OIDC login per person.
* **Fast Manual Entry:** Keyboard-friendly desktop register and an installable Mobile PWA quick-entry flow, with payee defaults, linked transfers, and split transactions.
* **Look-Ahead Calendar & Subscriptions:** Recurring bills, income, and a Wallos-style subscription tracker (shared & personal) projecting daily running balances 30–365 days ahead.
* **Budgets, Savings Goals & Net Worth:** Monthly category budgets, earmarked savings goals, Safe-to-Spend overview, financial reports, and future read-only **Ghostfolio** investment sync.
* **Bilingual UI:** Instant Dutch (`nl`) and English (`en`) language toggle.

## Tech Stack

* **App:** Next.js 15 (App Router, TypeScript), Tailwind CSS, shadcn/ui, `next-intl`
* **Database:** PostgreSQL 18 + Drizzle ORM (integer minor units / cents in `BIGINT`)
* **Auth:** Authentik OIDC (`AUTH_MODE=oidc`), with a local user switcher (`AUTH_MODE=dev`) for development
* **Delivery:** Multi-stage Docker build (`output: 'standalone'`) published via GitHub Actions to `ghcr.io/brhahlen/coffer`

## Local Development

```bash
cp .env.example .env
docker compose -f docker-compose.dev.yml up -d --wait
pnpm install
pnpm db:migrate
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). With `AUTH_MODE=dev`, use the built-in **Alex / Sam** dev user switcher to test multi-user workspaces.

### Verification Commands

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

## Homelab Production Deployment

1. Create an OAuth2/OpenID Connect provider & application in Authentik:
   * **Redirect URI:** `https://<your-coffer-host>/api/auth/callback`
   * **Post-logout Redirect URI:** `https://<your-coffer-host>/login`
2. Copy [`deploy/compose.yml`](./deploy/compose.yml) and [`.env.example`](./.env.example) into your homelab Docker stacks project, set `AUTH_MODE=oidc`, `APP_URL`, `DATABASE_URL`, `SESSION_SECRET`, and `OIDC_*`.
3. Pull and start `ghcr.io/brhahlen/coffer:stable` for tagged releases (or `:latest` for bleeding-edge `main` builds). Pending Drizzle migrations run automatically at container startup (`RUN_MIGRATIONS=true`).

## Build Phases

* [x] **Phase 0:** Foundation, Drizzle + PostgreSQL 18, Authentik OIDC, NL/EN PWA shell, Dockerfile & GHCR CI/CD
* [x] **Phase 1:** Workspaces, Accounts, Categories, Payees, Splits & Fast Manual Entry
* [x] **Phase 1.1:** Desktop Accounts Sidebar, Dark Mode, User Menu, Auto-Translating Categories & Tags
* [ ] **Phase 2:** Recurrence Engine, Look-Ahead Calendar & Wallos-Style Subscriptions
* [ ] **Phase 3:** Monthly Budgets, Savings Goals & Safe-to-Spend Dashboard
* [ ] **Phase 4:** Reports & Net Worth Tracking
* [ ] **Phase 5:** Cross-Workspace Helpers, Kids Mode & Multi-Currency
* [ ] **Phase 6:** Ghostfolio Sync, Optional Importers (Wallos/Quicken/Bank) & Hardening

## License

Licensed under the [GNU Affero General Public License v3.0](./LICENSE).
