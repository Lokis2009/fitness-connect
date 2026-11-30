import { computed, inject, linkedSignal, type Signal, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { User } from '@fitness-connect/data-access';
import { AuthService } from './auth-service';

/** Sign-out state of a signed-in page, from {@link injectSignOutFlow}. */
export interface SignOutFlow {
  /**
   * The user to show on the page: the signed-in user, or the last one while the page is leaving
   * for `/login` after sign out or an expired session. `null` once the user is gone for good.
   */
  readonly user: Signal<User | null>;
  /**
   * Clears the session and navigates to `/login`. Repeated calls while leaving are ignored.
   * Never rejects: resolves `true` when the navigation completed, `false` otherwise.
   */
  signOut(): Promise<boolean>;
}

/**
 * Sign-out handling shared by the signed-in pages. Call it in an injection context (a field
 * initializer of the page component).
 */
export function injectSignOutFlow(): SignOutFlow {
  const auth = inject(AuthService);
  const router = inject(Router);

  /** The last signed-in user, kept after the auth user goes `null`. */
  const lastUser = linkedSignal<User | null, User | null>({
    source: auth.user,
    computation: (current, previous) => current ?? previous?.value ?? null,
  });
  // Capture the current user now, in case the session ends before the page first reads `user`.
  lastUser();
  const signingOut = signal(false);

  const user = computed(() => {
    // Read on every evaluation so `lastUser` tracks each user before the auth user goes null.
    const last = lastUser();
    const current = auth.user();
    if (current) {
      return current;
    }
    // Sign out and an expired session (the auth interceptor) clear the user before the
    // navigation to `/login` finishes. Keep the last user until the page is gone.
    const leaving = signingOut() || router.currentNavigation() !== null;
    return leaving ? last : null;
  });

  async function navigateToLogin(): Promise<boolean> {
    try {
      return await router.navigateByUrl('/login');
    } catch {
      // A throwing guard or resolver: treat it as a navigation that did not complete.
      return false;
    }
  }

  async function signOut(): Promise<boolean> {
    // A repeated click would start a second navigation that cancels the first.
    if (signingOut()) {
      return false;
    }
    signingOut.set(true);
    // Capture the user before the session is cleared, even if the page has not read it yet.
    lastUser();
    auth.signOut();
    const navigated = await navigateToLogin();
    // The page stays when navigation fails, so stop showing the old user. A navigation that
    // was cancelled by a newer one (such as the 401 redirect) is still leaving the page.
    if (!navigated && !router.currentNavigation()) {
      signingOut.set(false);
    }
    return navigated;
  }

  return { user, signOut };
}
