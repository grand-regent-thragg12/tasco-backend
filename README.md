# Tasco Backend

[![Build Status](https://img.shields.io/github/actions/workflow/status/tasco-app/tasco-backend/ci.yml?branch=main)](https://github.com/tasco-app/tasco-backend/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D20.x-brightgreen)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue)](https://www.typescriptlang.org/)

> The API and orchestration layer powering Tasco — a micro-escrow payment platform for freelancers and clients, built on the Stellar network.

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [API Endpoints](#api-endpoints)
- [Database Schema](#database-schema)
- [Webhook System](#webhook-system)
- [Environment Variables](#environment-variables)
- [Database Setup](#database-setup)
- [Quick Start](#quick-start)
- [Staging Environment](#staging-environment)
- [Security Features](#security-features)
- [Error Handling](#error-handling)
- [Testing](#testing)
- [Contributing](#contributing)
- [Roadmap](#roadmap)
- [License](#license)

---

## Overview

**Tasco** is a micro-escrow payment platform that lets clients post short-form tasks, fund them into escrow, and release payment to freelancers on completion — with optional tips — settled on the **Stellar network** using both **USDC** and native **XLM**.

The `tasco-backend` service is the system of record and orchestration layer between the Tasco frontend (web/mobile clients) and the Stellar blockchain. It does **not** implement business logic inside a smart contract itself; instead it:

- Owns the relational source of truth for tasks, users, escrows, releases, and tips (PostgreSQL).
- Builds, signs, and submits Stellar transactions (payments, path payments, and Soroban smart contract invocations) on behalf of the platform.
- Tracks the lifecycle of an escrow from creation → funding → release/dispute → settlement.
- Listens for on-chain confirmation and horizon/Soroban RPC events and reconciles local state via a webhook + polling system.
- Exposes a versioned REST API consumed by the Tasco frontend and internal admin tooling.

In short: the frontend never talks to Stellar directly. Every balance-affecting action flows through this backend, which is the only service holding transaction-signing authority.

---

## Features

- **Task CRUD** — create, read, update, archive, and search tasks with status transitions (`draft → open → in_progress → submitted → completed/disputed`).
- **Escrow Lifecycle Management** — deterministic state machine covering escrow creation, on-chain funding confirmation, hold periods, release, partial release, refund, and dispute freeze.
- **Payment Release Processing** — validates release conditions, computes final payout (principal − platform fee + tip), and submits the on-chain release transaction.
- **Tip Calculation & Routing** — percentage- or fixed-amount tips attached to a release, routed atomically alongside the principal payout in the same Stellar transaction where possible.
- **USDC / XLM Dual-Asset Routing** — automatically selects the correct Stellar asset path (native XLM payment vs. USDC trustline/Soroban token transfer) based on task currency, with slippage-safe path payments when conversion is required.
- **Freelancer Withdrawal Processing** — freelancer-initiated withdrawal requests from their in-platform balance to an external Stellar address, with configurable minimums and daily caps.
- **Dispute Handling** — freezes an escrow's release eligibility, opens a dispute record, and exposes admin-only resolution endpoints (release to freelancer, refund to client, or split).
- **Stellar Transaction Submission** — a dedicated transaction service builds, signs (via a hardened key-management boundary), submits, and polls Horizon/Soroban RPC for confirmation, with retry and fee-bump support during network congestion.
- **Webhook Notifications** — outbound webhooks to the frontend/notification service on escrow state changes, release completion, and dispute events; inbound webhook endpoint for Stellar network event relays.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20.x (LTS) |
| Language | TypeScript 5.x |
| Web Framework | Express 4.x |
| Database | PostgreSQL 15+ |
| ORM / Query Builder | Prisma |
| Blockchain SDK | [`@stellar/stellar-sdk`](https://github.com/stellar/js-stellar-sdk) (Horizon + Soroban RPC) |
| Validation | Zod |
| Auth | JWT (access/refresh) via `jsonwebtoken` |
| Queueing | BullMQ (Redis-backed) for async release/withdrawal jobs |
| Testing | Jest, Supertest |
| Linting/Formatting | ESLint, Prettier |
| Process Management | PM2 (staging/production) |

---

## Architecture

The backend sits strictly between client applications and the Stellar network. All wallet-affecting state changes are written to PostgreSQL first (as pending), then submitted on-chain, then reconciled to a final state once confirmed.

```mermaid
flowchart LR
    subgraph Client["Client Applications"]
        WEB["Web App"]
        MOBILE["Mobile App"]
        ADMIN["Admin Dashboard"]
    end

    subgraph Backend["Tasco Backend (this repo)"]
        API["Express REST API"]
        SVC["Service Layer\n(Task / Escrow / Release / Tip)"]
        TXN["Stellar Transaction Service\n(build, sign, submit, poll)"]
        QUEUE["BullMQ Job Queue\n(async release & withdrawal jobs)"]
        WEBHOOK["Webhook Handler\n(inbound/outbound)"]
        DB[("PostgreSQL\ntasks / escrows / releases / tips / users")]
    end

    subgraph Stellar["Stellar Network"]
        HORIZON["Horizon API"]
        SOROBAN["Soroban RPC"]
        CONTRACT["Escrow Smart Contract\n(Soroban)"]
        LEDGER[("Stellar Ledger")]
    end

    WEB --> API
    MOBILE --> API
    ADMIN --> API

    API --> SVC
    SVC --> DB
    SVC --> QUEUE
    QUEUE --> TXN
    TXN --> WEBHOOK

    TXN -- "submit signed txn" --> HORIZON
    TXN -- "invoke contract" --> SOROBAN
    SOROBAN --> CONTRACT
    HORIZON --> LEDGER
    CONTRACT --> LEDGER

    LEDGER -. "confirmation / events" .-> HORIZON
    HORIZON -. "poll / stream" .-> TXN
    WEBHOOK -. "state change events" .-> WEB
    WEBHOOK -. "state change events" .-> MOBILE
```

**Flow summary:**

1. A client action (e.g., "fund escrow") hits the REST API.
2. The relevant service validates business rules and writes a `pending` row to PostgreSQL.
3. A job is enqueued for the Stellar Transaction Service, which builds and signs the transaction.
4. The transaction is submitted to Horizon (for classic payments) or Soroban RPC (for smart-contract-invoked escrow operations).
5. The transaction service polls for ledger confirmation, then updates the row to `confirmed` or `failed`.
6. Outbound webhooks notify subscribers (frontend, notification service) of the final state.

---

## Project Structure

```
tasco-backend/
├── src/
│   ├── routes/
│   │   ├── task.routes.ts         # /api/v1/tasks — task CRUD + search/filter endpoints
│   │   ├── escrow.routes.ts       # /api/v1/escrows — escrow creation, funding, status
│   │   ├── release.routes.ts      # /api/v1/releases — payment release + tip submission
│   │   ├── tip.routes.ts          # /api/v1/tips — tip config, history
│   │   ├── freelancer.routes.ts   # /api/v1/freelancers — profile, balance, withdrawals
│   │   ├── client.routes.ts       # /api/v1/clients — profile, funded task history
│   │   ├── dispute.routes.ts      # /api/v1/disputes — dispute lifecycle + admin resolution
│   │   ├── webhook.routes.ts      # /api/v1/webhooks — inbound Stellar/event listeners
│   │   ├── auth.routes.ts         # /api/v1/auth — login, refresh, logout
│   │   └── index.ts               # route aggregator mounted in app.ts
│   │
│   ├── services/
│   │   ├── task.service.ts        # task state machine, ownership checks
│   │   ├── escrow.service.ts      # escrow lifecycle state machine (create → fund → release/refund)
│   │   ├── release.service.ts     # payout calculation, fee deduction, release orchestration
│   │   ├── tip.service.ts         # tip calculation (flat/percentage), routing into release txn
│   │   ├── withdrawal.service.ts  # freelancer withdrawal request validation + processing
│   │   ├── dispute.service.ts     # dispute freeze logic, admin resolution actions
│   │   ├── stellar/
│   │   │   ├── stellarTransaction.service.ts  # build/sign/submit/poll for Horizon txns
│   │   │   ├── sorobanContract.service.ts     # Soroban smart contract invocations
│   │   │   ├── assetRouter.service.ts         # USDC vs XLM routing + path payment logic
│   │   │   └── keyManager.service.ts          # signing key access boundary (KMS/HSM-backed)
│   │   ├── webhook.service.ts     # outbound webhook dispatch + retry
│   │   └── notification.service.ts# email/push notification triggers on lifecycle events
│   │
│   ├── models/
│   │   ├── task.model.ts          # Task entity + Prisma type re-exports
│   │   ├── escrow.model.ts        # Escrow entity, status enum
│   │   ├── release.model.ts       # Release entity, payout breakdown type
│   │   ├── tip.model.ts           # Tip entity
│   │   ├── user.model.ts          # User entity (client/freelancer/admin roles)
│   │   ├── dispute.model.ts       # Dispute entity
│   │   └── webhookEvent.model.ts  # Inbound/outbound webhook event log entity
│   │
│   ├── middleware/
│   │   ├── auth.middleware.ts     # JWT verification, role guards
│   │   ├── validate.middleware.ts # Zod schema request validation
│   │   ├── rateLimit.middleware.ts# per-route/per-user rate limiting
│   │   └── errorHandler.middleware.ts # centralized error formatting
│   │
│   ├── utils/
│   │   ├── logger.ts              # structured (pino) logger
│   │   ├── asyncHandler.ts        # Express async route wrapper
│   │   ├── stellarAmount.ts       # stroop <-> decimal conversion, precision helpers
│   │   ├── feeCalculator.ts       # platform fee + tip math helpers
│   │   ├── apiResponse.ts         # standard success/error response shapes
│   │   └── constants.ts           # shared enums, network constants
│   │
│   ├── jobs/
│   │   ├── releaseQueue.ts        # BullMQ queue + worker for release processing
│   │   ├── withdrawalQueue.ts     # BullMQ queue + worker for withdrawal processing
│   │   └── ledgerPoller.ts        # background job polling Horizon for txn confirmation
│   │
│   ├── config/
│   │   ├── env.ts                 # typed environment variable loader/validator
│   │   ├── database.ts            # Prisma client instance
│   │   └── stellar.ts             # Horizon/Soroban network config per environment
│   │
│   ├── app.ts                     # Express app assembly (middleware, routes)
│   └── server.ts                  # process entrypoint (http server bootstrap)
│
├── prisma/
│   ├── schema.prisma               # database schema definition
│   ├── migrations/                 # generated SQL migrations
│   └── seed.ts                     # seed script for local/staging data
│
├── tests/
│   ├── unit/
│   └── integration/
│
├── .env.example
├── docker-compose.yml
├── tsconfig.json
├── package.json
└── README.md
```

---

## API Endpoints

All endpoints are prefixed with `/api/v1`. Auth column: `Public` (no token), `User` (valid JWT, any role), `Freelancer`/`Client` (role-restricted), `Admin` (admin role only).

### Tasks

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/tasks` | Client | Create a new task |
| `GET` | `/tasks` | User | List/search tasks (filter by status, tag, price range) |
| `GET` | `/tasks/:id` | User | Get a single task by ID |
| `PATCH` | `/tasks/:id` | Client | Update task details (only while in `draft`/`open`) |
| `DELETE` | `/tasks/:id` | Client | Archive/cancel a task (only if unfunded) |
| `POST` | `/tasks/:id/apply` | Freelancer | Freelancer applies to an open task |
| `POST` | `/tasks/:id/assign` | Client | Assign task to an applicant |
| `POST` | `/tasks/:id/submit` | Freelancer | Submit completed work for review |

### Escrows

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/escrows` | Client | Create an escrow record for an assigned task |
| `GET` | `/escrows/:id` | User | Get escrow details and current status |
| `POST` | `/escrows/:id/fund` | Client | Initiate on-chain funding of the escrow |
| `GET` | `/escrows/:id/status` | User | Poll on-chain funding/confirmation status |
| `POST` | `/escrows/:id/refund` | Admin | Refund escrow funds back to client |
| `GET` | `/escrows` | Admin | List all escrows (filter by status, asset type) |

### Releases

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/releases` | Client | Trigger a payment release for a completed task |
| `GET` | `/releases/:id` | User | Get release details, including payout breakdown |
| `GET` | `/releases/:id/status` | User | Poll on-chain release transaction status |
| `POST` | `/releases/:id/retry` | Admin | Retry a failed release transaction |

### Tips

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/tips` | Client | Attach a tip to a pending or existing release |
| `GET` | `/tips/:id` | User | Get tip details |
| `GET` | `/tips/history/:freelancerId` | User | Get tip history for a freelancer |

### Freelancers

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/freelancers/:id` | User | Get freelancer public profile |
| `GET` | `/freelancers/:id/balance` | Freelancer | Get available in-platform balance |
| `POST` | `/freelancers/:id/withdraw` | Freelancer | Request a withdrawal to an external Stellar address |
| `GET` | `/freelancers/:id/withdrawals` | Freelancer | List withdrawal history |
| `PATCH` | `/freelancers/:id` | Freelancer | Update profile / payout wallet address |

### Clients

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/clients/:id` | User | Get client public profile |
| `GET` | `/clients/:id/tasks` | Client | List tasks created by this client |
| `GET` | `/clients/:id/spend` | Client | Get funding/spend history summary |

### Disputes

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/disputes` | User | Open a dispute on an in-progress escrow |
| `GET` | `/disputes/:id` | User | Get dispute details |
| `POST` | `/disputes/:id/resolve` | Admin | Resolve a dispute (release, refund, or split) |
| `GET` | `/disputes` | Admin | List all open/resolved disputes |

### Webhooks & Auth

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/webhooks/stellar` | Public (signed) | Inbound Stellar/Horizon event relay endpoint |
| `POST` | `/auth/login` | Public | Authenticate and receive access/refresh tokens |
| `POST` | `/auth/refresh` | Public | Exchange a refresh token for a new access token |
| `POST` | `/auth/logout` | User | Invalidate the current refresh token |

---

## Database Schema

PostgreSQL, managed via Prisma migrations. Core tables:

### `users`
Stores all platform participants — clients, freelancers, and admins — in a single table with a `role` discriminator.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `email` | `text` | Unique |
| `password_hash` | `text` | bcrypt hash |
| `role` | `enum` | `client` \| `freelancer` \| `admin` |
| `stellar_public_key` | `text` | Payout/receiving wallet address |
| `display_name` | `text` | |
| `created_at` / `updated_at` | `timestamptz` | |

### `tasks`
Represents a unit of work posted by a client.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `client_id` | `uuid` | FK → `users.id` |
| `freelancer_id` | `uuid` \| `null` | FK → `users.id`, set on assignment |
| `title` / `description` | `text` | |
| `price_amount` | `numeric(20,7)` | Stored in decimal, precise to stroop |
| `price_asset` | `enum` | `USDC` \| `XLM` |
| `status` | `enum` | `draft`, `open`, `assigned`, `in_progress`, `submitted`, `completed`, `disputed`, `cancelled` |
| `created_at` / `updated_at` | `timestamptz` | |

### `escrows`
Tracks the on-chain-backed escrow record for a task, one-to-one with `tasks`.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `task_id` | `uuid` | FK → `tasks.id`, unique |
| `contract_address` | `text` | Soroban escrow contract instance address |
| `funding_tx_hash` | `text` \| `null` | Horizon/Soroban transaction hash of funding txn |
| `amount` | `numeric(20,7)` | Amount held in escrow |
| `asset` | `enum` | `USDC` \| `XLM` |
| `status` | `enum` | `pending_funding`, `funded`, `held`, `released`, `refunded`, `disputed` |
| `funded_at` | `timestamptz` \| `null` | |
| `created_at` / `updated_at` | `timestamptz` | |

### `releases`
Represents a payout event against a funded escrow — may include a tip.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `escrow_id` | `uuid` | FK → `escrows.id` |
| `freelancer_id` | `uuid` | FK → `users.id` |
| `principal_amount` | `numeric(20,7)` | Task price paid out |
| `platform_fee` | `numeric(20,7)` | Deducted platform fee |
| `tip_amount` | `numeric(20,7)` | Default `0` |
| `total_payout` | `numeric(20,7)` | `principal - platform_fee + tip` |
| `release_tx_hash` | `text` \| `null` | On-chain transaction hash |
| `status` | `enum` | `pending`, `submitted`, `confirmed`, `failed` |
| `created_at` / `updated_at` | `timestamptz` | |

### `tips`
Standalone tip records, linked to a release once processed.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `release_id` | `uuid` \| `null` | FK → `releases.id`, null until routed |
| `client_id` | `uuid` | FK → `users.id` |
| `freelancer_id` | `uuid` | FK → `users.id` |
| `amount` | `numeric(20,7)` | |
| `type` | `enum` | `flat` \| `percentage` |
| `created_at` | `timestamptz` | |

Additional supporting tables: `disputes` (linked to `escrows`), `withdrawals` (linked to `users`), `webhook_events` (audit log of inbound/outbound webhook deliveries).

---

## Webhook System

Tasco backend handles two distinct webhook directions:

**Inbound — Stellar network events**
`POST /api/v1/webhooks/stellar` receives event relays (e.g., from a Horizon streaming subscriber process or a third-party relay) for ledger events relevant to open transactions: payment confirmations, Soroban contract invocation results, and failed/expired transactions.

- Payload signatures are verified using an HMAC secret (`WEBHOOK_SIGNING_SECRET`) before processing.
- Each event is persisted to `webhook_events` for auditability and idempotency (deduplicated by `tx_hash` + `event_type`).
- Matching local records (`escrows`, `releases`, `withdrawals`) are transitioned to their confirmed/failed state.
- As a safety net independent of the inbound webhook, `src/jobs/ledgerPoller.ts` polls Horizon directly for any transaction still `pending` past a configurable threshold, so reconciliation never solely depends on webhook delivery.

**Outbound — lifecycle notifications**
On key state transitions (`escrow.funded`, `escrow.released`, `release.confirmed`, `dispute.opened`, `dispute.resolved`), `webhook.service.ts` dispatches signed POST requests to subscriber URLs configured per-environment (typically the frontend's notification service).

- Deliveries are retried with exponential backoff (up to 5 attempts) via the same BullMQ infrastructure used for on-chain jobs.
- Every outbound delivery attempt is logged with response status for debugging.

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `PORT` | Yes | Port the Express server listens on (default `4000`) |
| `NODE_ENV` | Yes | `development` \| `staging` \| `production` |
| `DATABASE_URL` | Yes | PostgreSQL connection string, e.g. `postgresql://user:pass@host:5432/tasco` |
| `REDIS_URL` | Yes | Redis connection string for BullMQ job queues |
| `STELLAR_NETWORK` | Yes | `testnet` \| `pubnet` |
| `STELLAR_HORIZON_URL` | Yes | Horizon API base URL for the selected network |
| `STELLAR_SOROBAN_RPC_URL` | Yes | Soroban RPC endpoint for smart contract calls |
| `STELLAR_SECRET_KEY` | Yes | Platform signing account secret key (see [Security Features](#security-features) — never committed, injected via secrets manager) |
| `USDC_CONTRACT_ADDRESS` | Yes | Soroban contract address for the USDC token used on the configured network |
| `ESCROW_CONTRACT_ADDRESS` | Yes | Deployed Soroban escrow smart contract address |
| `PLATFORM_FEE_BPS` | Yes | Platform fee in basis points applied on release (e.g. `250` = 2.5%) |
| `JWT_ACCESS_SECRET` | Yes | Signing secret for short-lived access tokens |
| `JWT_REFRESH_SECRET` | Yes | Signing secret for refresh tokens |
| `WEBHOOK_SIGNING_SECRET` | Yes | HMAC secret for verifying/signing webhook payloads |
| `LOG_LEVEL` | No | `debug` \| `info` \| `warn` \| `error` (default `info`) |
| `RATE_LIMIT_WINDOW_MS` | No | Rate limit window in ms (default `60000`) |
| `RATE_LIMIT_MAX` | No | Max requests per window per key (default `100`) |

See `.env.example` for a full template.

---

## Database Setup

```bash
# Generate the Prisma client from the schema
npx prisma generate

# Apply pending migrations (development)
npx prisma migrate dev

# Apply migrations in staging/production (non-interactive)
npx prisma migrate deploy

# Seed local development data (sample users, tasks, escrows)
npx prisma db seed

# Open Prisma Studio to inspect data locally
npx prisma studio
```

---

## Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/tasco-app/tasco-backend.git
cd tasco-backend

# 2. Install dependencies
npm install

# 3. Copy and configure environment variables
cp .env.example .env
# then edit .env with your DATABASE_URL, STELLAR_* keys, etc.

# 4. Start local infrastructure (PostgreSQL + Redis) via Docker
docker-compose up -d

# 5. Run database migrations and seed data
npx prisma migrate dev
npx prisma db seed

# 6. Start the development server (hot reload)
npm run dev

# Server will be available at http://localhost:4000
```

**Build & run in production mode locally:**

```bash
npm run build
npm start
```

---

## Staging Environment

- **Staging URL:** `https://staging-api.tasco.app`
- **Stellar Network:** `testnet` (Horizon: `https://horizon-testnet.stellar.org`)
- **Deployment:** staging deploys automatically on merge to `main` via CI/CD (GitHub Actions → build → push image → deploy). PM2 manages the process on the staging host with zero-downtime reload (`pm2 reload tasco-backend`).
- **Database migrations** run as a separate pre-deploy step (`prisma migrate deploy`) before the new app version is promoted, so schema changes are never applied by application boot.

**Required staging secrets** (configured in the deployment platform's secret store, never committed):

| Secret | Purpose |
|---|---|
| `DATABASE_URL` | Staging PostgreSQL instance connection string |
| `REDIS_URL` | Staging Redis instance connection string |
| `STELLAR_SECRET_KEY` | Testnet platform signing account secret |
| `USDC_CONTRACT_ADDRESS` | Testnet USDC Soroban contract address |
| `ESCROW_CONTRACT_ADDRESS` | Testnet escrow contract address |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Token signing secrets (staging-specific, rotated independently of production) |
| `WEBHOOK_SIGNING_SECRET` | Shared secret with staging frontend/notification service |

---

## Security Features

- **Authentication middleware** (`auth.middleware.ts`) — verifies short-lived JWT access tokens on every protected route; refresh tokens are rotated and stored hashed.
- **Role-based access control** — route-level guards restrict client/freelancer/admin-only actions (e.g., only a client can fund their own escrow; only admins can resolve disputes).
- **Input validation** (`validate.middleware.ts`) — every request body/query/param is validated against a Zod schema before reaching a controller; invalid input never reaches the service layer.
- **Rate limiting** (`rateLimit.middleware.ts`) — per-IP and per-authenticated-user limits on sensitive routes (auth, withdrawals, release submission) to mitigate brute-force and abuse.
- **Stellar transaction signing isolation** — the platform's `STELLAR_SECRET_KEY` is only ever loaded inside `keyManager.service.ts`, which is the sole module permitted to construct a `Keypair` and sign transactions; in production this boundary is backed by a KMS/HSM rather than a raw env secret.
- **Idempotent transaction submission** — every Stellar transaction is built with a unique memo/sequence tracked in the database to prevent duplicate submission on retry.
- **Webhook signature verification** — inbound webhooks are rejected unless their HMAC signature matches `WEBHOOK_SIGNING_SECRET`.
- **Least-privilege database access** — the application's PostgreSQL role is scoped to only the schemas/tables it needs; migrations run under a separate, more privileged role.

---

## Error Handling

All errors flow through the centralized `errorHandler.middleware.ts` and are returned in a consistent JSON envelope:

```json
{
  "success": false,
  "error": {
    "code": "ESCROW_NOT_FUNDED",
    "message": "Cannot release payment: escrow has not been funded on-chain.",
    "details": null
  }
}
```

- Known/expected failures (validation errors, business rule violations, not-found) are thrown as typed `AppError` instances with an HTTP status and stable `code`, caught centrally, and logged at `warn`.
- Unexpected exceptions (unhandled errors, downstream Stellar/Horizon failures) are logged at `error` with a stack trace and returned to the client as a generic `500 INTERNAL_ERROR` — internal details are never leaked in the response body.
- Stellar submission failures are classified (e.g., `tx_failed`, `tx_too_late`, `insufficient_balance`) and mapped to specific application error codes so the frontend can render actionable messaging.
- Successful responses follow the mirrored shape: `{ "success": true, "data": { ... } }`.

---

## Testing

```bash
# Run all unit tests
npm run test:unit

# Run integration tests (requires local Postgres + Redis via docker-compose)
npm run test:integration

# Run the full test suite with coverage
npm run test:coverage

# Run tests in watch mode during development
npm run test:watch
```

- **Unit tests** (`tests/unit/`) cover service-layer logic in isolation — fee/tip calculation, state machine transitions, asset routing decisions — with the database and Stellar SDK mocked.
- **Integration tests** (`tests/integration/`) exercise full request/response cycles against a real test database and a Stellar **testnet** account, verifying end-to-end escrow funding and release flows.

---

## Contributing

1. Fork the repo and create a feature branch: `git checkout -b feat/short-description`.
2. Run `npm run lint` and `npm run test:unit` before opening a PR — both must pass.
3. Keep PRs scoped to a single concern; include a clear description of the change and why.
4. Add or update tests for any behavior change.
5. Update relevant sections of this README (API table, schema, env vars) if your change affects them.
6. Open a PR against `main` and request review — at least one approval required before merge.

---

## Roadmap

- [ ] Multi-signature escrow release (client + freelancer co-sign for high-value tasks)
- [ ] Support for additional Stellar-native stablecoins beyond USDC
- [ ] Recurring/milestone-based task payouts
- [ ] Real-time escrow status via WebSocket subscriptions
- [ ] Automated dispute arbitration workflow with evidence uploads
- [ ] Freelancer reputation scoring based on release history
- [ ] Public API rate-limit tiers for third-party integrations
- [ ] Native support for Stellar contract-level fee sponsorship (fee bump for freelancers with zero XLM balance)

---

## License

Released under the [MIT License](./LICENSE).
