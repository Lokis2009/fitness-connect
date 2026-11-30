import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { AuthService } from '@fitness-connect/auth';
import { ApiClient, type User } from '@fitness-connect/data-access';
import {
  FcAppShell,
  FcButton,
  FcHeading,
  FcStack,
  FcState,
  FcText,
} from '@fitness-connect/ui';

type SessionCheck = 'loading' | 'confirmed' | 'failed';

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
          @case ('failed') {
            <fc-state variant="error" title="Session not confirmed">
              We could not confirm your session. Please try again later.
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
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);

  protected readonly check = signal<SessionCheck>('loading');
  /**
   * The user captured when sign-out starts. Sign out clears the auth user before navigation to
   * `/login` finishes, so the page keeps showing this user instead of an empty greeting.
   */
  private readonly signingOutUser = signal<User | null>(null);
  private signingOut = false;
  private readonly shownUser = computed(
    () => this.signingOutUser() ?? this.auth.user(),
  );
  protected readonly displayName = computed(
    () => this.shownUser()?.displayName ?? '',
  );
  protected readonly email = computed(() => this.shownUser()?.email ?? '');

  constructor() {
    this.api
      .getMe()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: () => this.check.set('confirmed'),
        error: () => this.check.set('failed'),
      });
  }

  protected async signOut(): Promise<void> {
    // A repeated click would start a second navigation that cancels the first.
    if (this.signingOut) {
      return;
    }
    this.signingOut = true;
    this.signingOutUser.set(this.auth.user());
    this.auth.signOut();
    let navigated = false;
    try {
      navigated = await this.router.navigateByUrl('/login');
    } finally {
      // The page stays when navigation fails, so stop showing the old user. A navigation that
      // was cancelled by a newer one (such as the 401 redirect) is still leaving the page.
      if (!navigated && !this.router.currentNavigation()) {
        this.signingOutUser.set(null);
        this.signingOut = false;
      }
    }
  }
}
