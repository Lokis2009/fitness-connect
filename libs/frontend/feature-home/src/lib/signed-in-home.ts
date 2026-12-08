import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { injectSignOut } from '@fitness-connect/auth';
import { ApiClient } from '@fitness-connect/data-access';
import {
  FcAlert,
  FcButton,
  FcCard,
  FcHeading,
  FcPage,
  FcStack,
  FcText,
} from '@fitness-connect/ui';

type SessionCheck = 'loading' | 'confirmed' | 'failed';

/**
 * Signed-in landing page shared by the client, trainer and admin apps. Placeholder for real
 * features: it greets the user, confirms the session against the API and offers sign out.
 */
@Component({
  selector: 'fc-signed-in-home',
  imports: [FcPage, FcCard, FcStack, FcHeading, FcText, FcAlert, FcButton],
  template: `
    <fc-page>
      <fc-card>
        <fc-stack>
          <fc-heading>Welcome, {{ displayName() }}</fc-heading>
          @switch (check()) {
            @case ('loading') {
              <fc-alert>Loading your account…</fc-alert>
            }
            @case ('failed') {
              <fc-alert variant="error">
                We could not confirm your session. Please try again later.
              </fc-alert>
            }
            @default {
              <fc-text variant="muted">{{ summary() }}</fc-text>
            }
          }
          <fc-button variant="secondary" (click)="session.signOut()">Sign out</fc-button>
        </fc-stack>
      </fc-card>
    </fc-page>
  `,
})
export class SignedInHome {
  private readonly api = inject(ApiClient);

  protected readonly check = signal<SessionCheck>('loading');
  /** Keeps the user that signed out while navigation to `/login` is pending. */
  protected readonly session = injectSignOut();
  private readonly shownUser = this.session.user;
  protected readonly displayName = computed(
    () => this.shownUser()?.displayName ?? '',
  );
  protected readonly summary = computed(() => {
    const user = this.shownUser();
    return user ? `${user.email} · ${user.role}` : '';
  });

  constructor() {
    this.api
      .getMe()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: () => this.check.set('confirmed'),
        error: () => this.check.set('failed'),
      });
  }
}
