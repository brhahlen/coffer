# Coffer

A self-hosted personal and household finance application — designed as a private replacement for **Quicken Deluxe** and **Wallos**.

## Key Features (Roadmap)

* **Shared Workspaces (Books):** Separate *Personal*, *Shared Household*, and future *Kids* ledgers under one Authentik OIDC login per person.
* **Fast Manual Entry:** Keyboard-friendly desktop register and an installable Mobile PWA quick-entry flow, with payee defaults, linked transfers, and split transactions.
* **Look-Ahead Calendar & Subscriptions:** Recurring bills, income, and a Wallos-style subscription tracker (shared & personal) projecting daily running balances 30–365 days ahead.
* **Budgets, Savings Goals & Net Worth:** Monthly category budgets, earmarked savings goals, Safe-to-Spend overview, financial reports, and future read-only **Ghostfolio** investment sync.
* **Bilingual UI:** Instant Dutch (`nl`) and English (`en`) language toggle.

## Tech Stack

* **App:** Next.js (App Router, TypeScript), Tailwind CSS, shadcn/ui, Recharts, `next-intl`
* **Database:** PostgreSQL + Drizzle ORM (integer minor units / cents for all monetary amounts)
* **Auth:** Authentik OIDC (`AUTH_MODE=oidc`), with a local user switcher (`AUTH_MODE=dev`) for development
* **Delivery:** Multi-stage Docker build published via GitHub Actions to `ghcr.io/brhahlen/coffer`

## Development & Deployment

* **Development:** This repository is the build workspace (includes a local `docker-compose.dev.yml` for PostgreSQL and Vitest/Playwright test suites).
* **Production:** Deployed separately in the homelab Docker stacks project by pulling `ghcr.io/brhahlen/coffer` and connecting it to the existing PostgreSQL and Authentik instances.

## Build Phases

* [ ] **Phase 0:** Foundation, Drizzle + PostgreSQL, Authentik OIDC, NL/EN PWA shell, Dockerfile & GHCR CI/CD
* [ ] **Phase 1:** Workspaces, Accounts, Categories, Payees, Splits & Fast Manual Entry
* [ ] **Phase 2:** Recurrence Engine, Look-Ahead Calendar & Wallos-Style Subscriptions
* [ ] **Phase 3:** Monthly Budgets, Savings Goals & Safe-to-Spend Dashboard
* [ ] **Phase 4:** Reports & Net Worth Tracking
* [ ] **Phase 5:** Cross-Workspace Helpers, Kids Mode & Multi-Currency
* [ ] **Phase 6:** Ghostfolio Sync, Optional Importers (Wallos/Quicken/Bank) & Hardening
