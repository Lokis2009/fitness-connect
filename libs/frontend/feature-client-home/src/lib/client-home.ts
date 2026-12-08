import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { injectSignOut } from '@fitness-connect/auth';
import { ApiClient, ApiError } from '@fitness-connect/data-access';
import {
  FcAppShell,
  FcButton,
  FcHeading,
  FcStack,
  FcState,
  FcText,
} from '@fitness-connect/ui';
import { catchError, map, of, startWith, Subject, switchMap } from 'rxjs';

type SessionCheck = 'loading' | 'confirmed' | 'failed' | 'expired';

/**
 * Client home: the signed-in landing page of client-web. Greets the client, confirms the session
 * with `GET /me`, shows an empty state until trainer search exists, and offers sign out.
 */
@Component({
  selector: 'fc-client-home',
  imports: [FcAppShell, FcButton, FcHeading, FcStack, FcState, FcText],
  template: `
    <fc-app-shell [userLabel]="displayName()">
      <fc-button slot="actions" variant="text" (click)="signOut()">Sign out</fc-button>
      <fc-stack gap="lg">
        <fc-heading>Welcome, {{ displayName() }}</fc-heading>
        @switch (check()) {
          @case ('loading') {
            <fc-state variant="info">Loading your account…</fc-state>
          }
          @case ('expired') {
            <fc-state variant="info">Your session has ended. Taking you to sign in…</fc-state>
          }
          @case ('failed') {
            <fc-state variant="error" title="Session not confirmed">
              We could not confirm your session. Please try again later.
              <fc-button fcStateAction variant="secondary" (click)="retry()">Try again</fc-button>
            </fc-state>
          }
          @default {
            <fc-text variant="muted">{{ email() }}</fc-text>
            <fc-state title="Your sessions">
              No sessions yet. Trainer search is coming soon.
            </fc-state>
          }
        }
      </fc-stack>
    </fc-app-shell>
  `,
})
export class ClientHome {
  private readonly api = inject(ApiClient);
  /**
   * Keeps the last user after the session ends, so an expired session (the auth interceptor signs
   * out on a 401 and redirects to /login) does not flash an empty greeting.
   */
  private readonly signOutFlow = injectSignOut({ keepLastUser: true });
  private readonly checks = new Subject<void>();

  protected readonly check = signal<SessionCheck>('loading');
  protected readonly displayName = computed(
    () => this.signOutFlow.user()?.displayName ?? '',
  );
  protected readonly email = computed(
    () => this.signOutFlow.user()?.email ?? '',
  );

  constructor() {
    this.checks
      .pipe(
        startWith(undefined),
        switchMap(() =>
          this.api.getMe().pipe(
            map((): SessionCheck => 'confirmed'),
            // A 401 means the session expired: the auth interceptor signs out and goes to /login.
            catchError((error: unknown) =>
              of<SessionCheck>(
                error instanceof ApiError && error.status === 401
                  ? 'expired'
                  : 'failed',
              ),
            ),
            startWith<SessionCheck>('loading'),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((state) => this.check.set(state));
  }

  protected retry(): void {
    this.checks.next();
  }

  protected signOut(): void {
    void this.signOutFlow.signOut();
  }
}
