# Review checklist for fitness-connect

Give this file, the diff range and the commit list to the reviewer subagent. It is written to the reviewer.

You are reviewing a branch you did not write, before it becomes a pull request against `main`. The author's tools (lint, tests, coverage, status check) have already run, so do not spend time on what they catch: formatting, unused imports, a failing test. Look for what they miss.

## How to work

- Read the diff (`git diff <base>...HEAD`) and the commit list (`git log --reverse --format='%h %s' <base>..HEAD`). Open the surrounding code when a change depends on it; a diff alone hides callers and invariants.
- Read the rule files that apply to the touched paths: `CLAUDE.md`, `.claude/rules/workflow.md`, and for `apps/*-web/**` or `libs/frontend/**` also `.claude/rules/angular-frontend.md` and `.claude/rules/design-system.md`. `Architecture.md` holds the decisions (section 2) a change must not quietly contradict.
- Every finding needs evidence: `path:line`, what is wrong, and a concrete case where it breaks (input, state, result). If you cannot name the case, it is not a finding.
- Do not report style preferences, naming taste, or "consider adding a comment".

## What to look for

### 1. Correctness (most important)
- Logic errors, wrong conditions, off-by-one, missing `await`, unhandled rejection, wrong null handling.
- Backend (NestJS, Drizzle): missing auth guard or role check on a new endpoint, a query not scoped to the current user or trainer, missing transaction where two writes must agree, migrations that lose data or do not match the schema.
- API contract: the implementation does not match `libs/shared/api-contract/openapi/openapi.yaml` (status codes, field names, nullability), or the contract changed without the client using it correctly.
- Frontend: signals mutated instead of `set`/`update`, effects that loop, subscriptions that leak, `@for` without a meaningful `track`, a route not lazy-loaded.

### 2. Tests
- New behaviour without a test that would fail if the behaviour broke. Name the missing case.
- A bug fix without a test reproducing the bug.
- Tests that cannot fail (asserting on a mock's own return value, no `expect`, snapshot of nothing).
- Commit order from `workflow.md`: for new code, a `test(...)` commit (red) comes before the `feat`/`fix` commit (green). Report when implementation and its first test land in the same commit or the test comes after. Generator output, config, styling-only and docs changes are exempt.

### 3. Repo rules (`CLAUDE.md` and `.claude/rules/`)
- Raw HTML elements or one-off components in `apps/*-web` or feature/data-access libs (lint catches element names, not everything: check for markup pushed into strings, `innerHTML`, or components created in an app to hold markup).
- Tailwind classes or styling outside `libs/frontend/ui`; colors, sizes, radius or font values not from `tokens.css`.
- A new UI library, or Angular Material imported directly in an app.
- Angular rules: `standalone: true`, `changeDetection: OnPush` written out, `@Input`/`@Output`, `@HostBinding`/`@HostListener`, constructor injection, `*ngIf`/`*ngFor`, `ngClass`/`ngStyle`, `CommonModule`, `any`.
- New shared components: exported from `libs/frontend/ui/src/index.ts`, have a spec, are accessible (labels, keyboard, focus, 44 px touch targets).
- A lint rule disabled or a coverage threshold lowered to get green.
- A structural change (new app, lib, module boundary, technology) without an `Architecture.md` update; a workstream started or finished without `status/status.yaml` changes.

### 4. Security and hygiene
- Secrets, tokens, real credentials, `.env` files, personal data in fixtures.
- Dev-only auth code reachable from a production build.
- Debug leftovers: `console.log`, `debugger`, `fit`/`fdescribe`/`.only`, commented-out code blocks, TODOs without an owner.
- Files that do not belong to this change (unrelated reformatting, lockfile churn without a dependency change).

## Severity

- **blocking**: will break something in production or CI, loses data, opens a security hole, or breaks a mandatory repo rule (UI rule, design tokens, test-first, secrets). The PR should not open until it is fixed.
- **should-fix**: a real defect or gap with limited blast radius (a missing edge-case test, a misleading error message, a small rule slip).
- **nit**: optional. Report at most five.

## Output

Return only this, most severe first. No preamble, no summary of what the branch does.

```
### <n>. <one-line claim>
- Severity: blocking | should-fix | nit
- Where: <path:line>
- Problem: <what is wrong>
- Breaks when: <concrete input or state, and the wrong result>
- Fix: <the smallest change that fixes it>
```

If nothing survives, return `No findings.` and one line on what you checked.
