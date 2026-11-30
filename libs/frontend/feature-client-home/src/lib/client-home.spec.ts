import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Navigation, provideRouter, Router } from '@angular/router';
import { AuthService } from '@fitness-connect/auth';
import { ApiClient, ApiError, type User } from '@fitness-connect/data-access';
import { Subject, throwError } from 'rxjs';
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

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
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
      main: () => root.querySelector('fc-app-shell main') as HTMLElement,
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

  beforeEach(() => {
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

  it('shows no personal details once the user is gone', () => {
    const { fixture, root } = setupConfirmed();

    user.set(null);
    fixture.detectChanges();

    expect(root.textContent).not.toContain('Casey');
    expect(root.textContent).not.toContain('casey@example.com');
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

    it('starts only one sign-out when the button is clicked twice', () => {
      getMe.mockReturnValue(new Subject<User>());
      signOut.mockImplementation(() => user.set(null));
      const { fixture, router, signOutButton } = setup();
      const navigate = vi
        .spyOn(router, 'navigateByUrl')
        .mockReturnValue(new Promise<boolean>(() => undefined));

      signOutButton()?.click();
      signOutButton()?.click();
      fixture.detectChanges();

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('keeps the greeting and email while sign-out navigation is pending', () => {
      signOut.mockImplementation(() => user.set(null));
      const { fixture, root, router, signOutButton } = setupConfirmed();
      vi.spyOn(router, 'navigateByUrl').mockReturnValue(
        new Promise<boolean>(() => undefined),
      );

      signOutButton()?.click();
      fixture.detectChanges();

      expect(root.querySelector('h1')?.textContent).toContain(
        'Welcome, Casey Client',
      );
      expect(root.textContent).toContain('casey@example.com');
    });

    it('keeps the greeting when another navigation cancels the sign-out navigation', async () => {
      signOut.mockImplementation(() => user.set(null));
      const { fixture, root, router, signOutButton } = setupConfirmed();
      vi.spyOn(router, 'navigateByUrl').mockResolvedValue(false);
      vi.spyOn(router, 'currentNavigation').mockReturnValue({} as Navigation);

      signOutButton()?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(root.querySelector('h1')?.textContent).toContain(
        'Welcome, Casey Client',
      );
    });

    it('drops the personal details when sign-out navigation does not complete', async () => {
      signOut.mockImplementation(() => user.set(null));
      const { fixture, root, router, signOutButton } = setupConfirmed();
      vi.spyOn(router, 'navigateByUrl').mockResolvedValue(false);

      signOutButton()?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(root.textContent).not.toContain('Casey Client');
      expect(root.textContent).not.toContain('casey@example.com');
    });

    it('allows a new sign-out after a navigation that did not complete', async () => {
      const { fixture, router, signOutButton } = setupConfirmed();
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(false);

      signOutButton()?.click();
      await fixture.whenStable();
      signOutButton()?.click();
      await fixture.whenStable();

      expect(navigate).toHaveBeenCalledTimes(2);
    });
  });
});
