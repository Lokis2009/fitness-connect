import { type Signal, computed, inject, linkedSignal, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { User } from '@fitness-connect/data-access';
import { AuthService } from './auth-service';

export interface SignOutOptions {
  /**
   * Keep showing the last signed-in user after `AuthService.user` becomes `null` without this
   * flow, for example when the auth interceptor ends an expired session and redirects to `/login`.
   * Default `false`: the user disappears with the session.
   */
  readonly keepLastUser?: boolean;
}

/** Sign-out state of a signed-in page. Create it with {@link injectSignOut}. */
export interface SignOutFlow {
  /**
   * The user the page should show. While sign-out navigates to `/login` it keeps the user that
   * signed out, so the page does not flash empty; it becomes `null` when that navigation fails.
   */
  readonly user: Signal<User | null>;
  /**
   * Ends the session and navigates to `/login`. Repeated calls while leaving are ignored. Never
   * rejects: a failed or rejected navigation leaves the page signed out and allows another try.
   */
  signOut(): Promise<void>;
}

/** Creates the sign-out flow for a signed-in page. Call it in an injection context. */
export function injectSignOut(options: SignOutOptions = {}): SignOutFlow {
  const auth = inject(AuthService);
  const router = inject(Router);

  /** The user captured when sign-out starts; sign out clears the auth user before navigation ends. */
  const signingOutUser = signal<User | null>(null);
  /** The last non-null user, for `keepLastUser`. */
  const lastUser = linkedSignal<User | null, User | null>({
    source: auth.user,
    computation: (current, previous) => current ?? previous?.value ?? null,
  });
  // linkedSignal is lazy: read it now so it holds the user before the session can end unread.
  lastUser();
  const sessionUser = options.keepLastUser ? lastUser : auth.user;
  let signingOut = false;

  const user = computed(() => signingOutUser() ?? sessionUser());

  async function signOut(): Promise<void> {
    // A repeated call would start a second navigation that cancels the first.
    if (signingOut) {
      return;
    }
    signingOut = true;
    signingOutUser.set(auth.user());
    auth.signOut();
    let navigated = false;
    try {
      navigated = await router.navigateByUrl('/login');
    } catch {
      // A guard threw or a lazy chunk failed to load: the page stays, handled below.
      navigated = false;
    }
    // The page stays when navigation fails, so stop showing the old user. A navigation that was
    // cancelled by a newer one (such as the 401 redirect) is still leaving the page.
    if (!navigated && !router.currentNavigation()) {
      signingOutUser.set(null);
      lastUser.set(null);
      signingOut = false;
    }
  }

  return { user, signOut };
}
