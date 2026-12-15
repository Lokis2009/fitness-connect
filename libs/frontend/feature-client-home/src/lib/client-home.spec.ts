import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '@fitness-connect/auth';
import { ApiClient, ApiError, type User } from '@fitness-connect/data-access';
import { defer, Subject, throwError } from 'rxjs';
import { ClientHome } from './client-home';

const client: User = {
  id: '6f1c1d4e-7a52-4a39-9d52-1f3c2f6f5a10',
  email: 'casey@example.com',
  displayName: 'Casey Client',
  role: 'client',
};

const EMPTY_STATE = 'No sessions yet. Trainer search is coming soon.';

describe('ClientHome', () => {
  const user = signal<User | null>(client);
  const signOut = vi.fn<() => void>();
  const getMe = vi.fn();

  /** `pending` keeps a navigation to `/login` running, as while the login page loads. */
  let loginGate: 'allow' | 'pending' = 'allow';

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'login',
            canActivate: [
              () =>
                loginGate === 'allow'
                  ? true
                  : new Promise<boolean>(() => undefined),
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
        { provide: ApiClient, useValue: { getMe } },
      ],
    });
    const fixture = TestBed.createComponent(ClientHome);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      root,
      router: TestBed.inject(Router),
      header: () => root.querySelector('fc-app-shell header') as HTMLElement,
      main: () => root.querySelector('fc-app-shell [role="main"]') as HTMLElement,
      signOutButton: () =>
        root.querySelector<HTMLButtonElement>('fc-app-shell header fc-button button'),
    };
  }

  /** Renders the page with the session already confirmed by the API. */
  function setupConfirmed() {
    const response = new Subject<User>();
    getMe.mockReturnValue(response);
    const page = setup();
    response.next(client);
    response.complete();
    page.fixture.detectChanges();
    return page;
  }

  function serverError(status: number) {
    return new ApiError(status, {
      type: 'about:blank',
      title: status === 401 ? 'Unauthorized' : 'Internal Server Error',
      status,
    });
  }

  beforeEach(() => {
    loginGate = 'allow';
    user.set(client);
    signOut.mockReset();
    getMe.mockReset();
  });

  describe('layout', () => {
    it('renders the page inside the app shell', () => {
      getMe.mockReturnValue(new Subject<User>());
      const { root, header, main } = setup();

      expect(root.querySelectorAll('fc-app-shell')).toHaveLength(1);
      expect(header()).not.toBeNull();
      expect(main()).not.toBeNull();
    });

    it('labels the shell header with the display name of the client', () => {
      getMe.mockReturnValue(new Subject<User>());
      const { header } = setup();

      expect(header().querySelector('[data-fc-user]')?.textContent).toContain(
        'Casey Client',
      );
    });

    it('puts the sign-out button in the shell header', () => {
      getMe.mockReturnValue(new Subject<User>());
      const { signOutButton } = setup();

      expect(signOutButton()?.textContent).toContain('Sign out');
    });
  });

  describe('greeting', () => {
    it('greets the client by display name in the page heading', () => {
      getMe.mockReturnValue(new Subject<User>());
      const { main } = setup();

      expect(main().querySelector('h1')?.textContent).toContain(
        'Welcome, Casey Client',
      );
    });

    it('shows the email of the client once the session is confirmed', () => {
      const { main } = setupConfirmed();

      expect(main().textContent).toContain('casey@example.com');
    });
  });

  describe('session check', () => {
    it('confirms the session with one GET /me call', () => {
      setupConfirmed();

      expect(getMe).toHaveBeenCalledTimes(1);
    });

    it('shows a loading state while the session is being confirmed', () => {
      getMe.mockReturnValue(new Subject<User>());
      const { main } = setup();

      expect(main().querySelector('[role="status"]')?.textContent).toContain(
        'Loading your account',
      );
      expect(main().textContent).not.toContain('casey@example.com');
      expect(main().textContent).not.toContain(EMPTY_STATE);
    });

    it('shows an error state when the session cannot be confirmed', () => {
      getMe.mockReturnValue(
        throwError(
          () =>
            new ApiError(500, {
              type: 'about:blank',
              title: 'Internal Server Error',
              status: 500,
            }),
        ),
      );
      const { main } = setup();

      expect(main().querySelector('[role="alert"]')?.textContent).toContain(
        'We could not confirm your session. Please try again later.',
      );
      expect(main().textContent).not.toContain('casey@example.com');
      expect(main().textContent).not.toContain(EMPTY_STATE);
      expect(main().textContent).not.toContain('Loading your account');
    });

    it('offers a retry that checks the session again', () => {
      getMe.mockReturnValueOnce(throwError(() => serverError(500)));
      const retry = new Subject<User>();
      getMe.mockReturnValueOnce(retry);
      const { fixture, main } = setup();

      const action = main().querySelector<HTMLButtonElement>(
        'fc-state [data-fc-state-action] fc-button button',
      );
      expect(action?.textContent).toContain('Try again');
      action?.click();
      fixture.detectChanges();

      expect(getMe).toHaveBeenCalledTimes(2);
      expect(main().textContent).toContain('Loading your account');
      expect(main().querySelector('[role="alert"]')).toBeNull();

      retry.next(client);
      fixture.detectChanges();

      expect(main().textContent).toContain('casey@example.com');
      expect(main().textContent).toContain(EMPTY_STATE);
    });

    it('shows the error again when the retry fails', () => {
      getMe.mockReturnValue(throwError(() => serverError(500)));
      const { fixture, main } = setup();

      main()
        .querySelector<HTMLButtonElement>('fc-state fc-button button')
        ?.click();
      fixture.detectChanges();

      expect(getMe).toHaveBeenCalledTimes(2);
      expect(main().querySelector('[role="alert"]')?.textContent).toContain(
        'We could not confirm your session.',
      );
    });

    it('keeps the greeting and shows no error while an expired session goes to the login page', async () => {
      loginGate = 'pending';
      // What the auth interceptor does on a 401: end the session, navigate, then fail the call.
      getMe.mockReturnValue(
        defer(() => {
          user.set(null);
          void TestBed.inject(Router).navigateByUrl('/login');
          return throwError(() => serverError(401));
        }),
      );
      const { fixture, main } = setup();
      await Promise.resolve();
      fixture.detectChanges();

      expect(main().querySelector('h1')?.textContent).toContain(
        'Welcome, Casey Client',
      );
      expect(main().querySelector('[role="alert"]')).toBeNull();
      expect(main().textContent).not.toContain('Please try again later');
      expect(main().textContent).toContain('Your session has ended.');
    });

    it('drops the loading state once the session is confirmed', () => {
      const { main } = setupConfirmed();

      expect(main().textContent).not.toContain('Loading your account');
      expect(main().querySelector('[role="alert"]')).toBeNull();
    });
  });

  describe('empty state', () => {
    it('shows the empty state once the session is confirmed', () => {
      const { main } = setupConfirmed();

      const panel = main().querySelector('fc-state [role="status"]');
      expect(panel?.textContent?.replace(/\s+/g, ' ').trim()).toContain(
        EMPTY_STATE,
      );
    });
  });

  it('keeps the last user when the session ends outside sign out', () => {
    const { fixture, main } = setupConfirmed();

    // The auth interceptor ends an expired session before its redirect to /login finishes.
    user.set(null);
    fixture.detectChanges();

    expect(main().querySelector('h1')?.textContent).toContain(
      'Welcome, Casey Client',
    );
  });

  describe('sign out', () => {
    it('signs out and goes to the login page', async () => {
      getMe.mockReturnValue(new Subject<User>());
      const { fixture, router, signOutButton } = setup();
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      signOutButton()?.click();
      await fixture.whenStable();

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/login');
    });

    it('drops the personal details when the sign-out navigation does not complete', async () => {
      signOut.mockImplementation(() => user.set(null));
      const { fixture, root, router, signOutButton } = setupConfirmed();
      vi.spyOn(router, 'navigateByUrl').mockResolvedValue(false);

      signOutButton()?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(root.textContent).not.toContain('Casey Client');
      expect(root.textContent).not.toContain('casey@example.com');
    });

    it('keeps the greeting and email while sign-out navigation is pending', () => {
      loginGate = 'pending';
      signOut.mockImplementation(() => user.set(null));
      const { fixture, root, signOutButton } = setupConfirmed();

      signOutButton()?.click();
      fixture.detectChanges();

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(root.querySelector('h1')?.textContent).toContain(
        'Welcome, Casey Client',
      );
      expect(root.textContent).toContain('casey@example.com');
    });
  });
});
