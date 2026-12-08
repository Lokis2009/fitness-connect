import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Navigation, Router, provideRouter } from '@angular/router';
import type { User } from '@fitness-connect/data-access';
import { AuthService } from './auth-service';
import { type SignOutOptions, injectSignOut } from './sign-out';

const admin: User = {
  id: '9a1c1d4e-7a52-4a39-9d52-1f3c2f6f5a10',
  email: 'admin@example.com',
  displayName: 'Ada Admin',
  role: 'admin',
};

describe('injectSignOut', () => {
  const user = signal<User | null>(admin);
  const signOut = vi.fn(() => user.set(null));

  function setup(options?: SignOutOptions) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'login', children: [] }]),
        {
          provide: AuthService,
          useValue: { user, isAuthenticated: computed(() => user() !== null), signOut },
        },
      ],
    });
    const flow = TestBed.runInInjectionContext(() => injectSignOut(options));
    return { flow, router: TestBed.inject(Router) };
  }

  beforeEach(() => {
    user.set(admin);
    signOut.mockClear();
  });

  it('shows the signed-in user', () => {
    const { flow } = setup();

    expect(flow.user()).toEqual(admin);
  });

  it('signs out and navigates to /login', async () => {
    const { flow, router } = setup();

    await flow.signOut();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(router.url).toBe('/login');
  });

  it('keeps the user that signed out while navigation is pending', () => {
    const { flow, router } = setup();
    vi.spyOn(router, 'navigateByUrl').mockReturnValue(new Promise<boolean>(() => undefined));

    void flow.signOut();

    expect(user()).toBeNull();
    expect(flow.user()).toEqual(admin);
  });

  it('starts only one sign-out when called twice', () => {
    const { flow, router } = setup();
    const navigate = vi
      .spyOn(router, 'navigateByUrl')
      .mockReturnValue(new Promise<boolean>(() => undefined));

    void flow.signOut();
    void flow.signOut();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('keeps the user when a newer navigation cancels the sign-out navigation', async () => {
    const { flow, router } = setup();
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(false);
    vi.spyOn(router, 'currentNavigation').mockReturnValue({} as Navigation);

    await flow.signOut();

    expect(flow.user()).toEqual(admin);
  });

  it('drops the user and allows another try when navigation does not complete', async () => {
    const { flow, router } = setup();
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(false);

    await flow.signOut();
    expect(flow.user()).toBeNull();

    await flow.signOut();
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  it('does not reject when navigation rejects, and allows another try', async () => {
    const { flow, router } = setup();
    vi.spyOn(router, 'navigateByUrl').mockRejectedValue(new Error('chunk failed'));

    await expect(flow.signOut()).resolves.toBeUndefined();
    expect(flow.user()).toBeNull();

    await flow.signOut();
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  it('drops the user when the session ends elsewhere by default', () => {
    const { flow } = setup();

    user.set(null);

    expect(flow.user()).toBeNull();
  });

  describe('with keepLastUser', () => {
    it('keeps the last user when the session ends elsewhere', () => {
      const { flow } = setup({ keepLastUser: true });

      user.set(null);

      expect(flow.user()).toEqual(admin);
    });

    it('follows a new signed-in user', () => {
      const { flow } = setup({ keepLastUser: true });
      const other = { ...admin, id: 'other', displayName: 'Other Admin' };

      user.set(other);

      expect(flow.user()).toEqual(other);
    });

    it('drops the user when sign-out navigation does not complete', async () => {
      const { flow, router } = setup({ keepLastUser: true });
      vi.spyOn(router, 'navigateByUrl').mockResolvedValue(false);

      await flow.signOut();

      expect(flow.user()).toBeNull();
    });
  });
});
