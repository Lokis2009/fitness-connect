# feature-admin-home

The admin home page: every user of the platform in a read-only table, filtered by role and paged. Import path: `@fitness-connect/feature-admin-home`. Tags: `scope:admin`, `type:feature`. The template contains only `fc-*` components from `@fitness-connect/ui`. Backlog: `docs/backlog/home-pages.md` (HP-5). It reads users through `data-access` (`ApiClient.listUsers`, `GET /v1/admin/users`) and the user and sign-out through `auth`. It may not depend on other feature libs.

## Public API

| Export | Description |
| --- | --- |
| `AdminHome` | Selector `fc-admin-home`. The page: app shell with Sign out, the "Users" heading, a role filter (All, Clients, Trainers, Admins), the users table (name, email, role, created date) with loading, empty, error-with-retry and not-allowed states, and pagination. |

## Running unit tests

Run `pnpm nx test feature-admin-home` (add `--coverage` for the 80% gate).
