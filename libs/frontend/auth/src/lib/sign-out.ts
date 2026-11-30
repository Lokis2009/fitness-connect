import type { Signal } from '@angular/core';
import type { User } from '@fitness-connect/data-access';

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
  void options;
  throw new Error('not implemented');
}
