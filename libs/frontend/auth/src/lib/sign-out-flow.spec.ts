import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Navigation, provideRouter, Router } from '@angular/router';
import type { User } from '@fitness-connect/data-access';
import { AuthService } from './auth-service';
import { injectSignOutFlow } from './sign-out-flow';

const client: User = {
  id: '6f1c1d4e-7a52-4a39-9d52-1f3c2f6f5a10',
  email: 'casey@example.com',
  displayName: 'Casey Client',
  role: 'client',
};

describe('injectSignOutFlow', () => {
  const user = signal<User | null>(client);
  const signOut = vi.fn<() => void>();
  /** Decides whether the `/login` route may activate; `pending` keeps the navigation running. */
  let loginGate: 'allow' | 'pending' = 'allow';

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'login',
            canActivate: [
              () => (loginGate === 'allow' ? true : new Promise<boolean>(() => undefined)),
            ],
            children: [],
          },
        ]),
        {
          provide: AuthService,
          useValue: {
            user,
            isAuthenticated: computed(() => user() !== null),
            signOut,
          },
        },
      ],
    });
    const flow = TestBed.runInInjectionContext(() => injectSignOutFlow());
    return { flow, router: TestBed.inject(Router) };
  }

  beforeEach(() => {
    user.set(client);
    loginGate = 'allow';
    signOut.mockReset();
    signOut.mockImplementation(() => user.set(null));
  });

  it('shows the signed-in user', () => {
    const { flow } = setup();

    expect(flow.user()).toEqual(client);
  });

  it('shows no user once the user is gone without leaving the page', () => {
    const { flow } = setup();
    flow.user();

    user.set(null);

    expect(flow.user()).toBeNull();
  });

  it('keeps the last user while an expired session navigates to the login page', async () => {
    loginGate = 'pending';
    const { flow, router } = setup();
    flow.user();

    // What the auth interceptor does on a 401: end the session, then navigate.
    user.set(null);
    void router.navigateByUrl('/login');
    await Promise.resolve();

    expect(router.currentNavigation()).not.toBeNull();
    expect(flow.user()).toEqual(client);
  });

  it('clears the session and navigates to the login page', async () => {
    const { flow, router } = setup();

    await expect(flow.signOut()).resolves.toBe(true);

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(router.url).toBe('/login');
  });

  it('keeps the user while the sign-out navigation is pending', () => {
    const { flow, router } = setup();
    vi.spyOn(router, 'navigateByUrl').mockReturnValue(new Promise<boolean>(() => undefined));

    void flow.signOut();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(flow.user()).toEqual(client);
  });

  it('ignores a second sign-out while the first is pending', async () => {
    const { flow, router } = setup();
    const navigate = vi
      .spyOn(router, 'navigateByUrl')
      .mockReturnValue(new Promise<boolean>(() => undefined));

    void flow.signOut();
    await expect(flow.signOut()).resolves.toBe(false);

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('drops the user and allows a new sign-out when the navigation does not complete', async () => {
    const { flow, router } = setup();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(false);

    await expect(flow.signOut()).resolves.toBe(false);

    expect(flow.user()).toBeNull();
    await flow.signOut();
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('keeps the user when another navigation cancels the sign-out navigation', async () => {
    const { flow, router } = setup();
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(false);
    vi.spyOn(router, 'currentNavigation').mockReturnValue({} as Navigation);

    await flow.signOut();

    expect(flow.user()).toEqual(client);
  });

  it('resolves false instead of rejecting when the navigation throws', async () => {
    const { flow, router } = setup();
    const navigate = vi
      .spyOn(router, 'navigateByUrl')
      .mockRejectedValue(new Error('guard failed'));

    await expect(flow.signOut()).resolves.toBe(false);

    expect(flow.user()).toBeNull();
    await flow.signOut();
    expect(navigate).toHaveBeenCalledTimes(2);
  });
});
