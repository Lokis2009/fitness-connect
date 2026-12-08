# Task: trainer home screen, UI layer

Assignee: UI design agent (uses the `frontend-component` skill)
Status: ready
Branch: `feat/trainer-home-ui`
Reference: [Trainer home screen design draft](../design/trainer-home-screen.md) (copy of `design_draft.md`)

## Goal

Build the visual layer of the trainer home screen (`/` in `apps/trainer-web`): a list of booking requests waiting for an answer, and a list of confirmed sessions for today and tomorrow. The result must look right in every state the draft describes and be ready for real data to be plugged in.

Out of scope here, owned by other workstreams: API contract and stubs, data-access stores, polling and focus refetch logic, the approval guard, the `/setup` page, and the email deep link plumbing. This task consumes data through inputs and outputs only.

## Rules that apply (read first)

- `CLAUDE.md`: all markup comes from `libs/frontend/ui` (`fc-*`). Apps and feature libs contain no raw HTML, no Tailwind classes, no new components that hold markup. Missing component means add it to the shared library first.
- `.claude/rules/design-system.md`: only tokens and type-scale steps from `tokens.css`. No new colors, sizes or weights. Flat style, no shadows, no emoji, touch targets of at least 44 px, 4.5:1 contrast. Trainer accent comes from `data-role="trainer"`.
- `.claude/rules/angular-frontend.md` and `.claude/rules/workflow.md`: signals, OnPush, `input()`/`output()`, skeleton first, then a failing spec (separate `test` commit), then implementation, Angular-style commit messages, no push.

## Deliverables

### 1. Shared components in `libs/frontend/ui`

Check `libs/frontend/ui/src/index.ts` first and reuse `fc-page`, `fc-card`, `fc-stack`, `fc-heading`, `fc-text`, `fc-button`, `fc-alert`. The library has no list, badge, empty state, skeleton, countdown or time-zone date component, so expect to add roughly these (names are suggestions, adjust if a better fit emerges):

| Component | Purpose |
|---|---|
| `fc-section` | Titled block with a heading and optional count, hosts one list and its states |
| `fc-list-state` (or states built into `fc-section`) | Loading, empty and error with retry. A failed fetch must never look like an empty list |
| `fc-booking-request-card` | One pending request (see states below) |
| `fc-session-card` | One confirmed session: time with zone, client, venue |
| `fc-countdown` | Time left until an absolute `expiresAt`, announces to screen readers sparingly, emits `expired` at zero |
| `fc-zoned-time` (or a pipe) | Formats an ISO instant in an IANA zone with a visible zone label, for example "Thu 10:00, Warsaw" |
| `fc-badge` / `fc-notice` | Outcome and late-window caption, if `fc-alert` does not cover it |

Each one: standalone, OnPush, exported from the public API, spec covering inputs, outputs and projection, AXE-clean.

### 2. `fc-booking-request-card` states

Input is a view model, not an API DTO. Define the interface in the UI library.

| State | Look and behavior |
|---|---|
| idle | Client name, session date and time with zone, price, venue, "Respond by HH:mm (zone)" plus countdown. Accept (primary) and Decline (secondary), both 48 px |
| highlighted | Same as idle with a visible emphasis for the request opened from the email link. Not color alone |
| submitting | Both buttons disabled, busy indicator on the pressed one |
| accepted | Short confirmation with the session time ("Accepted. Thu 10:00 Warsaw time"), no buttons |
| declined | Short confirmation, no buttons |
| unavailable | Terminal. Distinct message for expired, withdrawn and already decided. Not a generic error. No buttons |
| expired (client clock hit zero) | Disabled card, label "Expired", emits an event so the container can refetch |
| failed | Network error with unknown outcome: message plus retry, buttons re-enabled |
| late window | Caption "Cancelling later will be flagged" when the session starts within 3 hours. Accept still commits on one tap |

Outputs: `accept`, `decline`, `expired`, `retry`. The component never calls an API and never computes the window from the device clock beyond counting down to the supplied `expiresAt`.

### 3. Home page composition

- Replace the signed-in placeholder for the trainer app with a home page that composes the shared components. Put the page in a feature lib (for example `libs/frontend/feature-trainer-home`, tags `scope:trainer,type:feature`) or in `libs/frontend/feature-home` if that fits the existing structure better. Check `Architecture.md` and `nx.json` before choosing.
- Layout: page title, pending requests section first (sorted soonest deadline, as given by the data), then "Today and tomorrow" sessions grouped by day. Mobile first, trainers are on phones. Single column up to tablet, comfortable max width on desktop.
- Sign-out stays reachable.
- Each section has its own loading, empty and error state. Suggested empty copy: "No requests waiting" and "No sessions today or tomorrow". The "approved but not bookable" copy is an open question in the draft, so do not invent it.
- The page reads a view-model interface (signals) provided through an injection token. Do not write a fake that returns data from production code. Fixtures live in specs and in a dev-only preview, if you add one. The real store is wired by the data-access workstream.
- Show the highlighted request when the page receives a request id, and an inline notice when that id is not in the list (expired, answered or not theirs).

## Open items in the draft: do not decide silently

Card field set (client info beyond name, currency, whether the venue is redundant), the "approved but not bookable" copy, and "Cancelled by client" on confirmed sessions are open. Build the card so each of these is a small change (optional field, projected slot), and list in the PR what you assumed.

## Acceptance

- `pnpm nx run-many -t lint test build --projects=ui,trainer-web,<new feature lib>` is green, coverage at or above 80% per project.
- No lint rule disabled or loosened.
- Every state in section 2 renders and has a spec. Both lists show loading, empty and error.
- Keyboard: all actions reachable and visibly focused. Countdown does not spam screen readers.
- Checked in a browser at phone width (about 375 px) and desktop, using the `run` skill. Say so explicitly if a state could not be checked visually.
- Commit sequence per component: skeleton, `test` (red), `feat` (green).
- Update `Architecture.md` only if you change a structural decision (new lib, new boundary).
