import type { Signal } from '@angular/core';
import type { User } from '@fitness-connect/data-access';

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
  throw new Error('not implemented');
}
