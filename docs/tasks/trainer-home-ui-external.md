# Task for an external agent: trainer home screen, UI layer

This file is self-contained. You have no access to the repository, so everything you need is here: the task, the product spec, the design tokens, the existing components and the code rules. Where the spec is silent, make the smallest reasonable choice and list it under "Assumptions" in your answer.

## 1. What to deliver

Build the visual layer of the trainer home screen of a fitness booking web app (Angular 22, Tailwind CSS 4, Angular Material and CDK). The screen has two lists: booking requests waiting for the trainer's answer, and confirmed sessions for today and tomorrow. It must look right in every state in section 4.

Deliver:

1. Source for new shared UI components (TypeScript, inline templates where small, Tailwind classes, one spec per component).
2. Source for the home page that composes them, with a fixture-driven preview or spec data for every state.
3. Screenshots or a rendered preview at about 375 px (phone) and 1280 px (desktop), if your environment can render. If not, say so.
4. A short "Assumptions" list.

Out of scope: API, data fetching, polling, route guards, the `/setup` page, email deep-link routing. The components receive data through inputs and report actions through outputs.

## 2. Product spec

### Overview

The trainer home screen is the first product screen of the trainer app. It is for trainers an admin has approved. It shows two lists:

1. **Booking requests waiting for an answer.** Each card shows the client's name, the session date and time, the price, the venue and the deadline. A request expires 1 hour after the client submits it. The trainer accepts or declines on the card with one tap and no reason. An email alert links to the request on this screen.
2. **Confirmed sessions for today and tomorrow**, in the venue's time zone.

A trainer who is not approved does not see home (a separate `/setup` page handles them, not part of this task).

### Problem

A trainer has 1 hour to answer a booking request. If they miss it, the request expires and the client has to start over. The pending list is the only in-app alert surface, so it must never look empty when a fetch failed, and it must make the remaining time obvious.

### Goals relevant to the UI

- Pending requests first, each with client name, session date and time with zone, price, venue and deadline, sorted by soonest deadline (the data arrives sorted).
- Accept or decline on the card with one tap each, no reason. Both outcomes, and each way a race can end (already expired, withdrawn or decided), show a distinct result on the card without a reload.
- Confirmed sessions for today and tomorrow in the venue's time zone, with the zone shown.
- Both lists have loading, empty and error states. A failed fetch never looks like an empty list.
- A request opened from the email link is highlighted. If it is expired, answered or belongs to someone else, an inline notice says so, and the lists still load.

### Non-goals

Stats, earnings, reviews, calendar view, notification history, past sessions, cancel and record completion, profile or venue screens, client chat, WebSockets and push, an undo toast, an extra confirm tap on accept.

### Open questions (do not decide silently, keep each a small change)

- Card fields: which client information beyond the name, which currency, what the price includes, and whether the venue is redundant if each trainer has one venue.
- "Approved but not bookable": a newly approved trainer sees two empty lists. Proposed copy explains this with no link to a screen that does not exist. Not decided, so do not invent it.
- Whether confirmed sessions show "Cancelled by client".

### User journeys that shape the UI

1. **Answer from email.** Home opens with that request highlighted. It shows client name, date and time with zone, price, venue and time left. Accept confirms and the card shows the result.
2. **Signed out, opens the link.** After sign-in the same request is highlighted. If it expired, was answered or is not theirs, home shows a notice that says so, and lists load as normal.
3. **Request arrives while open.** It appears in the list without a reload (the data layer handles this, the list must render additions cleanly).
4. **Lost race.** Trainer taps Accept after expiry or withdrawal. The card says the request is no longer available. Not a generic error, no booking created.
5. **Late window.** A request for a session starting within 3 hours shows a caption that cancelling later will be flagged. Accept still commits on one tap.
6. **Check today's schedule.** Sessions in the venue's time zone with the zone label, soonest first. With none, an empty state.

## 3. Design system (hard constraints)

Style: flat. No gradients, no shadows, no emoji. Rounded corners, borders and spacing carry the look. Mobile first, trainers are on phones. Touch targets at least 44 px, text at 4.5:1 contrast or better. Only the tokens below exist: Tailwind's default palette, type sizes and shadows are removed. Do not add colors, sizes or weights.

### Color

| Utility | Value | Use |
|---|---|---|
| `page` | `#F6F7F4` | Page background |
| `surface` | `#FFFFFF` | Cards, inputs, pills |
| `ink` | `#14201A` | Primary text |
| `ink-muted` | `#4A554F` | Secondary text, captions |
| `line-input` | `#77817B` | Input and pill borders |
| `line-card` | `#D5DAD6` | Card and tile outlines |
| `accent` | trainer: `#2B3FA8` | Primary button, links. Everything interactive |
| `on-accent` | `#FFFFFF` | Text on `accent` |
| `danger` | `#B3261E` | Errors |

Muted text is never used on `accent`. Do not put the accent behind small text unless the text is white and at least 14 px.

### Shape and spacing

| Utility | Value | Use |
|---|---|---|
| `rounded-control` | 10 px | Inputs, buttons |
| `rounded-card` | 16 px | Cards, tiles |
| `rounded-pill` | 999 px | Pills, badges |
| `p-panel` | 56 px | Large panel padding |
| `gap-form` | 20 px | Between blocks |
| `gap-text` | 16 px | Headline and lead text |
| `mb-label` / `mt-label` | 6 px | Label spacing, hint and error under input |
| `h-control` | 48 px | Buttons and inputs |
| `min-h-touch` | 44 px | Rows, links |

Use `border` (1 px) for cards and pills. Standard Tailwind spacing steps (`p-4`, `gap-3`) remain available.

### Type scale

One step class sets size, line height and weight together. Do not add `font-*`, `leading-*` or arbitrary sizes next to it. Pick the step by meaning.

| Step | Size / weight | Color | Use |
|---|---|---|---|
| `text-title` | 32 / 700 | `ink` | Page title, the only `h1` |
| `text-heading` | 24 / 600 | `ink` | `h2`, section titles |
| `text-subheading` | 18 / 600 | `ink` | `h3`, card titles |
| `text-body` | 16 / 400 | `ink-muted` | Paragraphs |
| `text-button` | 16 / 600 | `on-accent` | Button label |
| `text-label` | 14 / 500 | `ink` | Labels |
| `text-caption` | 14 / 400 | `ink-muted` | Hints, captions |
| `text-link` | 14 / 600 | `accent` | Links, underline on hover only |
| `text-pill` | 13 / 600 | `ink` | Badges and pills |

Fonts: Inter for all interface text. No uppercase transforms, no letter-spacing tweaks, no italics. Emphasis by weight. Interface text stays at 13 px or more, below 14 px only at 600 weight.

## 4. Components to build

Existing shared components you can rely on (selector, inputs):

- `fc-page`: page wrapper, projects content.
- `fc-card`: surface with `rounded-card border border-line-card bg-surface p-6`, projects content. Host classes include `block w-full max-w-md`.
- `fc-stack`: layout wrapper. `direction` (`vertical` or `horizontal`), `gap` (`sm`, `md`, ...).
- `fc-heading`: `level` input (1 to 3), picks the step for the level.
- `fc-text`: `variant` input (`body`, `muted`, `small`).
- `fc-button`: `variant` (`primary`, secondary variants), `type`, `disabled`, `loading`. 48 px high, 10 px radius.
- `fc-alert`: `variant` input (`info`, error and so on), projects content.

Missing and needed (names are suggestions):

| Component | Purpose |
|---|---|
| `fc-section` | Titled block with heading and optional count, hosts one list and its states |
| list states | Loading (skeleton rows), empty (message), error (message with retry). Error must look clearly different from empty |
| `fc-booking-request-card` | One pending request, states below |
| `fc-session-card` | One confirmed session: time with zone, client, venue |
| `fc-countdown` | Time left until an absolute `expiresAt` timestamp. Announces to screen readers rarely (for example at 15, 5 and 1 minute, not every second). Emits `expired` at zero |
| `fc-zoned-time` or pipe | Formats an ISO instant in an IANA zone with a visible zone label, for example "Thu 10:00, Warsaw" |
| `fc-badge` / `fc-notice` | Outcome labels and the late-window caption, if `fc-alert` does not cover it |

### `fc-booking-request-card` states

Input is a view model you define (client name, `startsAt`, time zone, price with currency, venue, `expiresAt`, a state). Outputs: `accept`, `decline`, `expired`, `retry`. The component never calls an API and counts down only to the supplied `expiresAt`, never to a deadline computed from the device clock.

| State | Look and behavior |
|---|---|
| idle | Client name, session date and time with zone, price, venue, "Respond by HH:mm (zone)" plus countdown. Accept (primary) and Decline (secondary), both 48 px |
| highlighted | Idle with visible emphasis for the request opened from the email. Not color alone (border weight, label or icon-free marker) |
| submitting | Both buttons disabled, busy indicator on the pressed one |
| accepted | Short confirmation with session time ("Accepted. Thu 10:00 Warsaw time"), no buttons |
| declined | Short confirmation, no buttons |
| unavailable | Terminal. Distinct text for expired, withdrawn and already decided. Not a generic error. No buttons |
| expired (countdown hit zero) | Disabled card labelled "Expired", emits `expired` |
| failed | Network error with unknown outcome: message and retry, buttons usable again |
| late window | Caption "Cancelling later will be flagged" when the session starts within 3 hours. Accept still commits on one tap |

### Home page

- Title (`h1`), then "Booking requests" section, then "Today and tomorrow" sessions grouped by day. Mobile first, single column up to tablet, comfortable max width on desktop.
- A sign-out action stays reachable.
- Each section has its own loading, empty and error state. Suggested empty copy: "No requests waiting", "No sessions today or tomorrow".
- A notice appears when the highlighted request id is not in the list.
- The page reads a view-model interface made of signals, provided through an injection token. No fake data in production code. Fixtures only in specs or a preview.

## 5. Code rules

- Angular 22. Standalone components only. Do not write `standalone: true` or `changeDetection: OnPush`, both are defaults.
- Signals for state, `computed()` for derived values. Inputs with `input()`, outputs with `output()`, two-way with `model()`. Host bindings through the `host` object. No `@Input`, `@Output`, `@HostBinding`, `@HostListener`, no constructor injection (use `inject()`).
- Templates: native control flow only (`@if`, `@for` with `track`, `@switch`). No `ngClass`, `ngStyle`, `CommonModule`, `*ngIf`, `*ngFor`.
- Selector prefix `fc-`.
- All markup and Tailwind classes live inside the shared UI library components. The home page (outside the library) may only use `fc-*` elements, never `div`, `span`, `button` and the like, and no Tailwind classes. If you need a wrapper, make a layout component.
- Tailwind class names must appear as literals in source. Use a lookup map, not string concatenation of partial names.
- Accessibility: semantic elements, real labels, keyboard support, visible focus, WCAG AA, must pass AXE.
- Material components for behavior (buttons, overlays) are allowed inside the shared library only. Add no other UI library.
- Tests: a spec per component covering inputs, outputs and content projection. Aim for 80% coverage.

## 6. Acceptance checklist

- Every state in section 4 renders and has a test.
- Both lists show loading, empty and error. Error never looks like empty.
- Only tokens from section 3 are used. No shadows, gradients or emoji.
- Keyboard reachable, visible focus, countdown does not spam screen readers.
- Looks right at about 375 px and at desktop width.
- Assumptions list covers the open questions you had to touch.
