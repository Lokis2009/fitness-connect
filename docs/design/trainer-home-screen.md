# Trainer home screen

*   **Author:** Stanislav Blokh
*   **Status:** Draft
*   **Date:** 2026-11-15

--------------------------------------------------------------------------------

## Overview

The trainer home screen is the first product screen in `apps/trainer-web`. Today `/` shows a greeting and a sign-out button (`SignedInHome`, shared by the client, trainer and admin apps).

The new home is for trainers an admin has approved (PDR-009). It shows two lists:

1.  **Booking requests waiting for an answer.** Each card shows the client's name, the session date and time, the price, the venue and the deadline. A request expires 1 hour after the client submits it (PDR-006). The trainer accepts or declines on the card with one tap and no reason. The email alert (PDR-012) links to the request on this screen.
2.  **Confirmed sessions for today and tomorrow**, in the venue's time zone (PDR-019).

A trainer who is not approved does not see home. A separate URL, `/setup`, shows their verification status. A guard sends non-approved trainers from `/` to `/setup`, and approved trainers from `/setup` back to `/`.

Home is the starting point of the trainer app. It has no metric of its own. The PRD already measures request response time and expiry rate (section 9), and home exists to move those numbers.

## The Problem

A trainer has 1 hour to answer a booking request. If they miss it, the request expires and the client has to start over. The PRD requires an email and an in-app alert for each request (PDR-012), but the trainer app has no screen that can show a request.

Three gaps follow from that:

*   **No place to answer.** There is no list of pending requests and no accept or decline action.
*   **No in-app alert.** The pending list is the only in-app surface. If it doesn't refresh on its own, a trainer with the tab open sees nothing while the clock runs.
*   **No way to tell trainers apart.** Anyone with the trainer role reaches `/`, whether or not an admin has approved them. The guards read only the role from the token. The API has no approval status, and no bookings, venue or time zone data.

The proposed solution is a trainer-only home that lists pending requests first, then confirmed sessions for today and tomorrow. It refreshes on its own so it works as the in-app alert. A guard and a read-only `/setup` page separate approved trainers from the rest. Accept and decline are decided by the server, so a race with expiry, withdrawal or another acceptance always has one clear outcome.

## Goals

*   An approved trainer sees pending booking requests first, each with client name, session date and time with zone, price, venue and deadline, sorted by soonest deadline.
*   An approved trainer can accept or decline a request on its card with one tap each and no reason. Both outcomes, and each way a race can end (already expired, withdrawn or decided), show a distinct result on the card without a reload.
*   The pending list works as the in-app alert. It refetches when the tab regains focus and on a regular interval while visible, so a new request appears without a manual reload.
*   An approved trainer sees confirmed sessions for today and tomorrow in the venue's time zone, with the zone shown.
*   Both lists have loading, empty and error states. A failed fetch never looks like an empty list.
*   The email alert links to a specific request on home. A signed-out trainer who opens the link signs in and lands on that request. An expired, answered or foreign request shows an inline notice, not a blank page.
*   A trainer who is not approved can reach only `/setup`, which shows their verification status. The API enforces approval on its own, and the client guard is only a better screen.
*   The contract (approval status, pending and confirmed lists, accept and decline outcomes) is defined first, then the API stubs, shared UI components, data access, guard and home, following the repo workflow (skeleton, failing test, implementation).

## Non-Goals

*   Stats, earnings, reviews, a calendar view, notification history and past sessions.
*   Cancel and record completion. Both come later. A session that has passed and was never recorded does not appear on home.
*   Profile, venue and verification-submission screens, and navigation to any screen that does not exist yet. `/setup` is read-only.
*   Client chat or contact.
*   A home-specific success metric.
*   WebSockets and push notifications.
*   Any recording beyond the PRD's status changes with timestamps. Alert sent or failed, `firstViewedAt` and the decision channel are not recorded, so the expiry rate cannot be read against alert delivery.
*   An undo toast or an extra confirm tap on accept.

## Open Questions

*   **Card fields (O7, O9, O12)**: Which client information is shown beyond the name, what currency and venue-entry cost the price includes, and whether each trainer has one venue (which makes the venue on every card redundant)? The card field set is provisional until these are decided.
*   **Approved but not bookable**: A newly approved trainer still has to publish availability and price, so home shows two empty lists. Proposed: static copy that explains this, with no link to a screen that does not exist. Not decided.
*   **Routes reachable while unapproved**: Which routes besides `/setup` stay open to an unapproved trainer (profile and venue screens, once they exist)? Proposed: an explicit allow-list, with every other route behind the approval guard. Not decided.
*   **Release gate**: Home must not ship to real users before cancel and record completion exist. PRD acceptance item 10 cannot pass without a recording path. Confirm this as a rule.
*   **Existing trainers**: Existing and seeded trainers have no approval value. What default or backfill keeps dev login and the e2e scenarios working?
*   **Login return URL**: Does the current login keep the query string when it returns the user to the original page (`returnUrl`)? Reviewers could not confirm it. This must be checked before the deep link is built.
*   **Client cancellation**: A client can cancel a confirmed session (PDR-010), which removes the row. Should home show "Cancelled by client" for today and tomorrow, or rely on refresh and on the notification rules (O6)?

## Critical User Journeys (CUJs)

### CUJ 1: Answer a request from the email

*   **Given**: An approved trainer is signed in. A client has submitted a request 5 minutes ago, and the trainer received the email.
*   **When**: The trainer opens the link in the email.
*   **Then**: Home opens with that request highlighted. It shows client name, date and time with zone, price, venue and the time left. Tapping Accept confirms the booking and the card shows the result. The session appears under today or tomorrow if it falls in that window.

### CUJ 2: Open the email link while signed out

*   **Given**: An approved trainer has no active session.
*   **When**: The trainer opens the email link.
*   **Then**: They sign in and land on home with the same request highlighted. If the request has expired, been answered or belongs to someone else, home shows a notice that says so, and the lists load as normal.

### CUJ 3: A request arrives while home is open

*   **Given**: An approved trainer has home open in a visible tab.
*   **When**: A client submits a request.
*   **Then**: Within the refresh interval the request appears in the pending list without a reload. If the tab was in the background, the list refreshes when the tab regains focus.

### CUJ 4: A request is lost to a race

*   **Given**: A request is pending and the trainer is about to answer.
*   **When**: The request expires or the client withdraws before the tap lands, and the trainer taps Accept.
*   **Then**: The server rejects the call. The card shows that the request is no longer available. It does not show a generic error, and no booking is created.

### CUJ 5: A late-window request

*   **Given**: A pending request is for a session that starts within 3 hours of now.
*   **When**: The trainer views the card.
*   **Then**: The card shows a caption that cancelling later will be flagged. Accept still commits on one tap.

### CUJ 6: Check today's schedule

*   **Given**: An approved trainer has confirmed sessions today and tomorrow.
*   **When**: The trainer opens home.
*   **Then**: Sessions show in the venue's time zone with the zone label, soonest first. With none, the list shows an empty state.

### CUJ 7: A trainer who is not approved signs in

*   **Given**: A trainer has not yet been approved. Their status is incomplete, submitted or changes requested.
*   **When**: The trainer signs in or opens `/`.
*   **Then**: They are sent to `/setup`, which shows their status and, for changes requested, the admin's reason. It links to no missing screen. When an admin approves them, the next status check moves them to home.

### CUJ 8: The approval check fails

*   **Given**: The status request fails or times out.
*   **When**: The trainer opens `/`.
*   **Then**: The app shows an error with a retry. It does not show home and does not redirect to `/setup`.

--------------------------------------------------------------------------------

*Drafted with EGM*
