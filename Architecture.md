# Fitness Connect – Architecture

Source of truth for architecture decisions. Update this file whenever a decision changes.

First-release product scope is defined in the [scheduled sessions PRD](docs/prd/scheduled-in-person-sessions.md) and [product decision log](docs/decisions/first-release.md). The diagrams and module catalog below include the longer-term vision; they are not a first-release checklist.

Status legend: **Decided** = confirmed by the product owner. **Proposed** = recommendation, not yet confirmed. **Open** = needs a decision.

## 1. Product summary

A marketplace connecting fitness trainers with clients ("Uber for fitness trainers").

- Clients find trainers and either **request one on demand** or **book a scheduled slot**.
- Sessions are **in person at a gym/venue** or **online by video**.
- Launch scope: single city/country, one language, small team.
- First release: scheduled, in-person sessions with trainer approval within 1 hour and at least 3 hours' notice; clients pay trainers directly in person. On-demand dispatch, online sessions, and platform payments are deferred (PDR-001 to PDR-004, PDR-006, PDR-007).

## 2. Decisions

| # | Area | Decision | Status |
|---|------|----------|--------|
| D1 | Monorepo | Nx | Decided |
| D2 | Frontend | Angular | Decided |
| D3 | Backend | NestJS (TypeScript) | Decided |
| D4 | Backend style | Modular monolith | Decided |
| D5 | Database | PostgreSQL + PostGIS | Decided |
| D6 | Cloud | AWS | Decided |
| D7 | Auth | Amazon Cognito, email and password for now, hosted login page acceptable. Chosen for lowest cost and simplest setup; paid usage starts only in production | Decided |
| D8 | Matching | Long-term: on-demand dispatch and scheduled booking. First release: scheduled booking with trainer approval within 1 hour (PDR-001, PDR-003, PDR-006) | Decided |
| D9 | Session types | Long-term: in person at gym/venue and online video. First release: in person only (PDR-002) | Decided |
| D10 | Client apps at launch | Client web, Trainer web, Admin web (all Angular) | Decided |
| D11 | Payments | First release: client pays trainer directly in person; platform payments deferred (PDR-004). Future provider/model undecided; isolate behind a module boundary when introduced | Decided (future provider/model: Open) |
| D12 | Venues | Modelled as a simple location entity, extensible later | Decided (provisional) |
| D13 | Scale/locale | Single city/country, one language | Decided |
| D14 | Package manager / workspace | pnpm, Nx classic (path-alias) setup, no TS project references (`@nx/angular` does not support them) | Decided |
| D15 | Shared UI library | `libs/frontend/ui`, import path `@fitness-connect/ui`, selector prefix `fc`, built on Angular Material + CDK, styled with Tailwind CSS and design tokens | Decided |
| D16 | Raw HTML rule | Apps and feature libs use only `fc-*` components (and `ng-*` structural elements) in templates. Enforced by ESLint (`no-restricted-syntax` in the root `eslint.config.mjs`), switched off only in `libs/frontend/ui` | Decided |
| D17 | API contract | Contract first: hand-written OpenAPI in `libs/shared/api-contract` is the source of truth; frontend types are generated from it; CI compares the NestJS-generated spec to it | Decided |
| D18 | ORM | Drizzle ORM with `drizzle-kit` migrations; PostGIS via custom types | Decided |
| D19 | CI | GitHub Actions running `nx affected` | Decided |
| D20 | Local dev auth | API issues dev-only JWTs via `POST /v1/dev/login` for seeded users; same JWT guard later validates Cognito tokens. Dev module and the frontend `/dev-login` route never exist in production builds: the API needs an explicit `NODE_ENV` (no default) and mounts the dev module only outside production, and each app's production build replaces `provide-app-auth.ts` and `dev-login-routes.ts` (`fileReplacements`), checked in CI by `pnpm check:prod-bundles`. Until the Cognito implementation exists, production builds use `UnconfiguredAuthService` | Decided |
| D21 | Local infrastructure | Docker Compose: Postgres with PostGIS, Redis, Phoenix (trace UI on `127.0.0.1:6006`, auth off because it is loopback only) | Decided |
| D22 | Trainer approval status | The approval status is part of the signed-in user: `GET /v1/me` returns flat optional fields `trainerStatus`, `trainerStatusNote` and `trainerVenueTimeZone` (all `null` for clients and admins). Frontend route guards read `auth.user().trainerStatus` synchronously, and the API enforces approval on its own with a guard that answers 403 `trainer-not-approved`. A separate trainer resource and a Cognito group claim were rejected (see `docs/designs/trainer-home.md`) | Decided |
| D23 | In-app alert | In the first release, polling is the in-app alert for new booking requests (PDR-012): the trainer home refreshes every 30 seconds while the tab is visible and when it becomes visible. Email stays the primary alert. WebSockets are a later option (section 6.3) | Decided |
| D24 | Problem details | Problem details (RFC 9457) carry an optional `code` extension member, so a client can tell one 403 or 409 from another (for example `trainer-not-approved`, `booking-expired`). The contract describes the codes in text and does not make them an enum | Decided |
| D25 | Cross-module reads | A module that needs another module's data calls that module's public lookup, in one batched call, and merges the result in memory. It does not query the other module's tables. Example: `booking` gets client names from `identity` (`UsersService.displayNames`) and venues from `trainers` (`TrainersService.venuesByIds`) | Decided |
| D26 | Tracing | Traces go to Arize Phoenix through `@arizeai/phoenix-otel` (OpenTelemetry, OTLP over HTTP). The API starts tracing only when `PHOENIX_COLLECTOR_ENDPOINT` is set, so tests and CI export nothing. Locally Phoenix runs in Docker Compose. Hosting Phoenix outside local dev is open (section 8). The package needs Node 22.15+, so `.nvmrc` pins Node 22 | Decided (production hosting: Open) |
| D27 | IaC | AWS CDK in TypeScript, Nx project `apps/infra`, tested with CDK assertion tests | Decided |
| D28 | Dev environment | One shared `dev` environment on AWS, deployed from `main` by GitHub Actions through OIDC. Design and cost choices in `docs/plans/dev-environment.md`. It serves development builds with the dev login until Cognito is connected, so it holds fake data only | Decided |

## 3. High-level architecture

```
 Client web (Angular)   Trainer web (Angular)   Admin web (Angular)
          \                    |                    /
           \                   |                   /
            +-------- CloudFront / S3 (static) ----+
                               |
                      Application Load Balancer
                               |
                  +------------+------------+
                  |   NestJS modular monolith |  (REST + WebSocket gateway)
                  |   ECS Fargate, N tasks    |
                  +--+--------+--------+------+
                     |        |        |
              PostgreSQL   Redis    S3 (media)
              + PostGIS  (cache,   
              (RDS)      pub/sub,
                         queues)
                     |
          External: Cognito/Auth0, payment provider,
          video provider, maps/geocoding, push/email/SMS
```

### 3.1 Why a modular monolith

Small team, single market, unclear payment/venue models. One deployable keeps delivery fast and operations simple. Module boundaries are enforced so a module (likely matching/real-time) can be extracted later without a rewrite.

## 4. Monorepo layout (Nx)

```
apps/
  client-web/        Angular – client-facing app
  trainer-web/       Angular – trainer-facing app
  admin-web/         Angular – back office
  api/               NestJS – modular monolith
  api-e2e/ *-e2e/    End-to-end tests
libs/
  shared/
    api-contract/    OpenAPI-generated or hand-written DTO types shared by FE and BE
    util/            Framework-agnostic helpers
  frontend/
    ui/              Shared Angular component library (design system)
    data-access/     API clients, state stores
    auth/            Auth guards, interceptors, token handling
    feature-*/       Feature libs per app domain (search, booking, schedule...)
  backend/
    <domain>/        One lib per backend module (see section 5)
status/
  status.yaml        Hand-edited workstreams; the source for STATUS.md
tools/
  status/            Generator for STATUS.md (pnpm status:generate, status:check)
```

Rules:
- Nx module boundary tags enforced via ESLint (`scope:client`, `scope:trainer`, `scope:admin`, `scope:api`, `scope:shared`, and `type:feature|data-access|ui|util`).
- Frontend apps never import backend libs. Shared code goes only through `libs/shared`.
- Cross-module backend calls go through each module's public API (index barrel or events), never through another module's internals or tables.
- `STATUS.md` is generated from `status/status.yaml`, the open questions in section 10, the plan, PRD and decision docs, and the Nx project list. Never edit it by hand. CI runs `pnpm status:check` and fails when it is stale.

## 5. Backend modules (NestJS)

| Module | Responsibility |
|--------|----------------|
| `identity` | Users, roles (client, trainer, admin), link to Cognito/Auth0 identities |
| `trainers` | Trainer profiles, specialties, certifications, verification status, pricing |
| `clients` | Client profiles, goals, preferences |
| `locations` | Venues/locations, geocoding, PostGIS queries, service radius |
| `availability` | Trainer working hours, time off, slot generation |
| `booking` | Scheduled bookings, lifecycle (pending, confirmed, declined, expired, withdrawn, cancelled, completed; PRD section 6), cancellation rules |
| `dispatch` | On-demand requests: find nearby available trainers, offer, accept/decline, timeouts |
| `sessions` | Session lifecycle for both in-person and online, check-in/out |
| `video` | Video room creation and tokens (provider behind an interface) |
| `payments` | Pricing, charges, refunds, commission, payouts (provider behind an interface) |
| `reviews` | Ratings and reviews after sessions |
| `notifications` | Email, push, SMS, in-app; consumes domain events |
| `realtime` | WebSocket gateway: dispatch offers, status updates, presence |
| `admin` | Verification queue, disputes, moderation, reporting |

Inter-module communication: synchronous calls via public module APIs for queries; in-process domain events (NestJS EventEmitter, or an outbox table later) for side effects such as notifications.

## 6. Key design areas

### 6.1 Two matching flows
- **Scheduled booking**: client browses/searches trainers (PostGIS distance + filters), picks a slot generated by `availability`, creates a booking. Slot reservation must be transactional to avoid double booking (row-level locks or an exclusion constraint on time ranges).
- **On-demand dispatch**: client creates a request, `dispatch` finds eligible nearby trainers who are online, offers the job in rank order with a timeout, first accept wins. Needs trainer presence and (for in-person) live location, delivered over WebSockets with Redis for shared state and pub/sub across API instances.

Both flows end in the same `sessions` entity so downstream logic (payments, reviews, notifications) is shared.

### 6.2 Geospatial
PostGIS `geography` columns with GiST indexes. Nearest-trainer and radius queries run in the database. Geocoding and place search via an external maps provider (**Open**).

### 6.3 Real-time
Polling first; WebSockets proposed. The first release uses polling for the trainer's in-app alert (D23). Later real-time features would use a NestJS WebSocket gateway (Socket.IO proposed) with the Redis adapter so multiple API tasks can broadcast to each other. Status: **Proposed**.

### 6.4 Authentication and authorization
- Managed identity provider issues JWTs; the API validates them and maps them to internal users and roles.
- Role-based access control in NestJS guards. Per-resource ownership checks in services.
- Provider: Amazon Cognito (D7), hosted login page for now. Each app's login page is a thin "Sign in" landing page. Roles (client, trainer, admin) are carried as Cognito groups in the JWT.
- Keep it swappable: use standard OIDC in the frontend (not Amplify), hide the provider behind the `AuthService` interface, store users in our own database keyed by the token `sub`, and avoid Cognito-specific custom attributes.
- Development is free and offline: a fake `AuthService` implementation in the frontend and a stub JWT guard in the API. A real Cognito user pool is created only for staging and production. Verify current Cognito pricing and free-tier limits before launch.
- Revisit if phone or social login becomes required, or if a fully custom branded sign-in flow is needed. Those are Cognito's weak spots.

### 6.5 Payments (provider undecided)

First-release override (PDR-004): platform payments are deferred. Clients pay trainers directly in person. The future design below does not require payment code, earnings accounting, or payment-provider onboarding for the first release.
All payment logic sits behind a `PaymentProvider` interface in `payments`. Design constraints to keep either path open:
- Store money as integer minor units plus currency code.
- Keep a payment ledger independent of the provider.
- Booking and dispatch call `payments` through its public API only.
Provider and model (marketplace with payouts vs off-platform): **Open**. This affects trainer onboarding and compliance (KYC) and should be settled before building trainer onboarding.

### 6.6 Online video
Provider behind a `VideoProvider` interface in `video`. Candidates: Daily, Twilio Video, LiveKit, Amazon Chime SDK. **Open**.

### 6.7 Venues
Modelled as a `Location` entity (name, address, point, type). Whether partner gyms become first-class actors with their own accounts is **Open** and deferred; the model must not block it.

### 6.8 Data
- PostgreSQL on RDS, PostGIS extension enabled.
- ORM/migrations: **Open**. Prisma has weaker PostGIS support (raw SQL needed); TypeORM or Drizzle or Kysely with raw geospatial queries are alternatives.
- Redis (ElastiCache) for cache, presence, pub/sub, and job queues (BullMQ proposed).
- S3 for profile photos, certification documents. Pre-signed URL uploads.

## 7. Frontend architecture (Angular)

- Latest stable Angular, standalone components, signals, new control flow. **Proposed**.
- Three separate apps, one per audience, to keep bundles, permissions, and release cycles independent. Shared UI and data-access libs avoid duplication.
- State management: signals-based stores per feature; NgRx SignalStore proposed. **Open**.
- API access: typed clients generated from the backend OpenAPI spec (`libs/shared/api-contract`). **Proposed**.
- Real-time: a shared data-access service wraps the WebSocket connection.
- Maps: provider-agnostic wrapper in a shared lib. Provider **Open**.
- Responsive/PWA from the start: no native apps at launch, but client and trainer apps will be used on phones. Push via web push is limited on iOS; revisit if native apps are added.
- SSR for the public trainer search and profile pages (SEO). **Proposed**.

Implementation plans: `docs/plans/phase-1-repo-foundation.md` (all apps, API, database, login pages) and `docs/plans/trainer-web.md`.

### 7.1 Shared UI library rule

Angular coding standards (signals, standalone defaults, native control flow, Signal Forms, `@Service`, accessibility) are in `.claude/rules/angular-frontend.md`. The `frontend-component` skill in `.claude/skills/` holds the workflow for creating and composing components.

- All markup lives in `libs/frontend/ui`. Templates elsewhere (apps, feature and data-access libs, including inline templates) may contain only `fc-*` components and `ng-*` elements such as `ng-container` and `ng-template`.
- Layout is a shared component too (`fc-stack` exists; add grid, container, and so on there as needed).
- Material and Tailwind are implementation details of the shared library. Apps never import `@angular/material` components directly or use Tailwind classes in their templates.
- A missing component is created in the shared library first, exported from `src/index.ts`, then used.
- Styling setup (see `apps/client-web` as the reference): each app has `.postcssrc.json` with `@tailwindcss/postcss`, a `src/styles.css` that imports `tailwindcss`, `libs/frontend/ui/src/styles/tokens.css` (Tailwind `@theme` design tokens) and a `@source` pointing at the UI library, and lists `libs/frontend/ui/src/styles/material-theme.scss` (Material system tokens via `mat.theme`) in the `styles` array of its `build` target. Tailwind is not combined with Sass; the Material theme is a separate stylesheet.
- Design tokens and typography: `libs/frontend/ui/src/styles/tokens.css` is the single source (neutrals, per-role accent set by `<html data-role>`, radius, spacing, and a semantic type scale where `text-title` sets size, line height and weight together). Tailwind's default palette, type sizes and shadows are cleared so only tokens exist. `material-theme.scss` points Material at the same tokens. Usage rules: `.claude/rules/design-system.md`.
- Lint exceptions: `router-outlet` is allowed in templates, and `src/index.html` is not linted.
- Known gap: the rule checks element names only. Raw elements created in TypeScript (for example `document.createElement`) are not caught.

## 8. Infrastructure (AWS)

- Static frontends: S3 + CloudFront.
- API: ECS Fargate behind an ALB, containerized with Docker, autoscaling on CPU/requests. WebSocket support via ALB with sticky sessions not required when using the Redis adapter.
- DB: RDS PostgreSQL (Multi-AZ in production). Cache: ElastiCache Redis.
- Secrets: AWS Secrets Manager / SSM Parameter Store.
- IaC: AWS CDK in TypeScript (D27).
- CI/CD: GitHub Actions. `ci.yml` runs `nx affected` for lint, test, build and e2e; `deploy-dev.yml` deploys `main` to the dev environment (D28).
- Environments: local (Docker Compose with Postgres+PostGIS and Redis), dev (shared, AWS, see `docs/plans/dev-environment.md`), staging, production. Dev is cost-trimmed (no NAT, no Redis, single-AZ micro database); staging and production follow the diagram above.
- Observability: structured logs to CloudWatch, metrics and tracing via OpenTelemetry. Error tracking (Sentry proposed).

## 9. Cross-cutting concerns

- **Security**: input validation on every endpoint (class-validator), rate limiting, helmet, CORS allow-list, least-privilege IAM, encryption at rest and in transit.
- **Privacy**: location data and health-adjacent data are sensitive. Define retention and consent rules before launch. Applicable regulations depend on the launch country (**Open**).
- **Trust and safety**: trainer verification, reviews, reporting, and admin moderation are part of the product, not an afterthought.
- **Time zones**: store timestamps in UTC; store venue/user time zone for display and slot generation.
- **Testing**: unit tests per lib, API integration tests against a real Postgres+PostGIS container, Playwright e2e for critical flows (booking, dispatch).
- **API versioning**: URL prefix `/v1`; OpenAPI spec generated from NestJS.

## 10. Open questions

Single list of unresolved decisions. When one is answered, move it to section 2 and delete it here. Items marked Resolved stay until the next cleanup.

| # | Question | Blocks | Default if unanswered |
|---|----------|--------|-----------------------|
| 1 | Future platform payment model and provider | Future payment collection and payouts; not first-release booking | First release: pay trainer in person; platform payments deferred (PDR-004) |
| 2 | ~~Identity provider~~ | | Resolved: Amazon Cognito (D7) |
| 3 | Video provider (Daily, Twilio, LiveKit, Chime SDK) | Future online sessions; deferred from first release | No video integration in first release (PDR-002) |
| 4 | Maps and geocoding provider | Service area, venue picker, geo search | Venue as text plus coordinates |
| 5 | ~~ORM~~ | | Resolved: Drizzle (D18) |
| 6 | ~~IaC tool~~ | | Resolved: AWS CDK (D27); CI is GitHub Actions (D19) |
| 7 | Launch country (regulation, currency, payment provider availability, VAT) | Payments, privacy rules | Single currency, no tax handling |
| 8 | Whether venues become first-class partners | `locations` data model | Venue is a simple location entity (D12) |
| 9 | Trainer verification requirements (documents, background checks) | Onboarding, admin queue | Document upload plus manual admin review |
| 10 | Cancellation and no-show policies; future commission policy | Booking lifecycle; commission is deferred with platform payments | Open: resolve cancellation/no-show rules before implementation; see PRD |
| 11 | On-demand dispatch: in person only or online too? How are offers ranked (distance, rating, price)? | `dispatch` module, trainer requests screen | In person only; offers shown as received |
| 12 | Native mobile apps (out of scope at launch) | Nothing now | Revisit after launch |
| 13 | ~~API foundation availability~~ | | Resolved: API foundation exists; business-domain contracts remain to be designed |

Related plan: `docs/plans/trainer-web.md` (its Q1 to Q7 map to items 2, 1, 9, 11, 4, 3, 13 above).

## 11. Status and next steps

Current status and next steps live in [STATUS.md](STATUS.md), generated from `status/status.yaml`. Do not list them here.

The current step is the trainer home: the approved trainer's pending booking requests and today's and tomorrow's sessions, plus a read-only `/setup` page for trainers who are not approved. Design: [docs/designs/trainer-home.md](docs/designs/trainer-home.md).

Phase 1 (foundation and login) is done: the Nx workspace, the three Angular apps, the NestJS API, Postgres with PostGIS, the OpenAPI contract, and a login page in each app that signs in against the real API (development auth). Playwright runs 9 scenarios per app against the live stack (`pnpm nx e2e e2e`; Playwright starts the API and the apps and uses its own `fitness_connect_e2e` database).

## 12. Known follow-ups from Phase 1

- **Bundle budgets.** The three apps warn that the initial bundle is about 510 kB against a 500 kB budget (shared UI and Material). Raise the budget or trim the bundle.
- **Contract versus Nest.** The contract is checked against real responses by schema-validation tests, but the CI comparison of a Nest-generated spec to the hand-written one (D17) is not built because `@nestjs/swagger` is not installed.
- **Accessibility checks.** `axe-core` is not installed, so accessibility is covered by explicit assertions, not an AXE run. The Material outline, spinner and theme have been exercised by e2e but not reviewed visually.
- **Commit guard.** The hook that enforces commit format and green checks is in the gitignored `.claude/settings.local.json`, so it protects only this machine.
- **Local setup notes.** Official PostGIS images are amd64 only and run under emulation on Apple Silicon. The `docker` CLI path may need adding to your shell (`/Applications/Docker.app/Contents/Resources/bin`).
- **Formatting.** Prettier is configured but not applied consistently across the repo.

## 12a. Known follow-ups from the dev environment

- **Never deployed yet.** The stacks are covered by assertion tests and `cdk synth`, and the image was built and started locally, but no AWS resources have been created from this code. Expect the first run to need small fixes.
- **Public dev login.** Anyone with a dev URL can sign in as a seeded user. Add a WAF IP allow-list on the distributions if that becomes a concern.
- **TLS.** The API connects to RDS with `sslmode=no-verify` (encrypted, certificate not checked) and CloudFront reaches the ALB over HTTP inside AWS. Bake the RDS CA bundle into the image and add a certificate and HTTPS listener (needs a domain) before staging.
- **Migration ordering.** Migrate and seed run after the new API version is live, so migrations must be backward compatible for one release.
- **Dev builds.** Dev serves unoptimised development builds; the Cognito work should add a staging environment that serves production builds.
- **No Redis.** ElastiCache is added with the first feature that uses Redis.

## 13. Form controls

Form controls in the shared UI library implement `FormValueControl` from `@angular/forms/signals` and bind with `[formField]` (Angular 22.2 uses `[formField]`, not `[field]`). `fc-form-field` provides the `FC_FORM_FIELD` token that links label, hint and error to the wrapped control for accessibility. Feature libs cannot write a native `<form>`, so they use `fc-form` with `[form]` bound to a Signal Forms field tree.
