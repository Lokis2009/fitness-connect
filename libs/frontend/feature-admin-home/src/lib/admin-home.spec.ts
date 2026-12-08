import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService, type User } from '@fitness-connect/auth';
import {
  ApiClient,
  ApiError,
  type AdminUser,
  type ListUsersQuery,
  type UserPage,
} from '@fitness-connect/data-access';
import { type Observable, Subject, of, throwError } from 'rxjs';
import { AdminHome } from './admin-home';

const admin: User = {
  id: '9a1c1d4e-7a52-4a39-9d52-1f3c2f6f5a10',
  email: 'admin@example.com',
  displayName: 'Ada Admin',
  role: 'admin',
};

function adminUser(n: number, role: AdminUser['role'] = 'client'): AdminUser {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    email: `user${n}@example.com`,
    displayName: `User ${n}`,
    role,
    // Noon UTC, so the shown date is the same in every time zone within 11 hours of UTC.
    createdAt: '2026-11-01T12:00:00.000Z',
  };
}

function userPage(items: AdminUser[], total = items.length, page = 1): UserPage {
  return { items, total, page, pageSize: 25 };
}

function problem(status: number, title: string): ApiError {
  return new ApiError(status, { type: 'about:blank', title, status });
}

describe('AdminHome', () => {
  const user = signal<User | null>(admin);
  const signOut = vi.fn(() => user.set(null));
  let listUsers: ReturnType<typeof vi.fn<(query?: ListUsersQuery) => Observable<UserPage>>>;

  /** `settle: false` renders without waiting, for a request that has not answered yet. */
  async function setup(response: () => Observable<UserPage>, { settle = true } = {}) {
    listUsers = vi.fn(response);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'login', children: [] }]),
        {
          provide: AuthService,
          useValue: {
            user,
            isAuthenticated: computed(() => user() !== null),
            signIn: vi.fn(),
            signOut,
          },
        },
        { provide: ApiClient, useValue: { listUsers } },
      ],
    });
    const fixture = TestBed.createComponent(AdminHome);
    if (settle) {
      await fixture.whenStable();
    } else {
      fixture.detectChanges();
    }
    const root = fixture.nativeElement as HTMLElement;
    const stable = () => fixture.whenStable();
    return {
      fixture,
      root,
      stable,
      text: () => root.textContent ?? '',
      buttonNamed: (name: string) =>
        Array.from(root.querySelectorAll('button')).find((b) =>
          b.textContent?.includes(name),
        ),
      cells: () =>
        Array.from(root.querySelectorAll('tr[mat-row]')).map((row) =>
          Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim()),
        ),
      selectRole: async (value: string) => {
        const select = root.querySelector('select') as HTMLSelectElement;
        select.value = value;
        select.dispatchEvent(new Event('change'));
        await stable();
      },
      nextPage: async () => {
        (root.querySelector('button.mat-mdc-paginator-navigation-next') as HTMLButtonElement).click();
        await stable();
      },
      range: () => root.querySelector('.mat-mdc-paginator-range-label')?.textContent?.trim(),
    };
  }

  beforeEach(() => {
    user.set(admin);
    signOut.mockClear();
  });

  it('shows the shell with the signed-in user and the Users heading', async () => {
    const { root } = await setup(() => of(userPage([])));

    expect(root.querySelector('fc-app-shell')).not.toBeNull();
    expect(root.querySelector('[data-fc-user]')?.textContent).toContain('Ada Admin');
    expect(root.querySelector('h1')?.textContent?.trim()).toBe('Users');
  });

  it('loads the first page of all roles', async () => {
    await setup(() => of(userPage([])));

    expect(listUsers).toHaveBeenCalledTimes(1);
    expect(listUsers).toHaveBeenCalledWith({ role: undefined, page: 1, pageSize: 25 });
  });

  it('shows name, email, role badge and created date for each user', async () => {
    const { root, cells } = await setup(() =>
      of(userPage([adminUser(1, 'client'), adminUser(2, 'trainer'), adminUser(3, 'admin')])),
    );

    const headers = Array.from(root.querySelectorAll('th')).map((th) => th.textContent?.trim());
    expect(headers).toEqual(['Name', 'Email', 'Role', 'Created']);
    expect(cells()).toEqual([
      ['User 1', 'user1@example.com', 'Client', 'Nov 1, 2026'],
      ['User 2', 'user2@example.com', 'Trainer', 'Nov 1, 2026'],
      ['User 3', 'user3@example.com', 'Admin', 'Nov 1, 2026'],
    ]);
    expect(root.querySelectorAll('td fc-badge')).toHaveLength(3);
  });

  it('shows a loading state until the users arrive', async () => {
    const response = new Subject<UserPage>();
    const { text, stable, cells } = await setup(() => response, { settle: false });

    expect(text()).toContain('Loading users…');

    response.next(userPage([adminUser(1)]));
    response.complete();
    await stable();

    expect(text()).not.toContain('Loading users…');
    expect(cells()).toHaveLength(1);
  });

  it('shows the empty state when no user matches', async () => {
    const { text } = await setup(() => of(userPage([])));

    expect(text()).toContain('No users match this filter');
  });

  it('shows an error with a retry action that loads again', async () => {
    let calls = 0;
    const { text, buttonNamed, stable, cells } = await setup(() =>
      ++calls === 1 ? throwError(() => problem(500, 'Server Error')) : of(userPage([adminUser(1)])),
    );

    expect(text()).toContain('We could not load the users.');
    const retry = buttonNamed('Try again');
    expect(retry).toBeDefined();

    retry?.click();
    await stable();

    expect(listUsers).toHaveBeenCalledTimes(2);
    expect(cells()).toHaveLength(1);
    expect(text()).not.toContain('We could not load the users.');
  });

  it('shows a not-allowed message without retry on 403', async () => {
    const { root, text, buttonNamed } = await setup(() =>
      throwError(() => problem(403, 'Forbidden')),
    );

    expect(text()).toContain('Not allowed');
    expect(text()).toContain('Your account is not allowed to view users.');
    expect(buttonNamed('Try again')).toBeUndefined();
    expect(root.querySelector('table')).toBeNull();
  });

  it('hides the role filter on 403, so no known-forbidden request can be sent', async () => {
    const { root } = await setup(() => throwError(() => problem(403, 'Forbidden')));

    expect(root.querySelector('fc-select')).toBeNull();
    expect(listUsers).toHaveBeenCalledTimes(1);
  });

  describe('when the session expires', () => {
    it('keeps the user label after the user is cleared', async () => {
      const { root, stable } = await setup(() => of(userPage([])));

      user.set(null);
      await stable();

      expect(root.querySelector('[data-fc-user]')?.textContent).toContain('Ada Admin');
    });

    it('shows no load error or retry on a 401', async () => {
      const { text, buttonNamed } = await setup(() =>
        throwError(() => problem(401, 'Unauthorized')),
      );

      expect(text()).not.toContain('We could not load the users.');
      expect(buttonNamed('Try again')).toBeUndefined();
    });
  });

  it('offers All, Clients, Trainers and Admins as role filters', async () => {
    const { root } = await setup(() => of(userPage([])));

    const options = Array.from(root.querySelectorAll('option')).map((o) => o.textContent?.trim());
    expect(options).toEqual(['All', 'Clients', 'Trainers', 'Admins']);
    expect(root.querySelector('label')?.textContent?.trim()).toBe('Role');
  });

  it('reloads with the chosen role', async () => {
    const { selectRole } = await setup(() => of(userPage([])));

    await selectRole('trainer');

    expect(listUsers).toHaveBeenLastCalledWith({ role: 'trainer', page: 1, pageSize: 25 });
  });

  it('shows the total and moves to the next page', async () => {
    const { range, nextPage } = await setup(() =>
      of(userPage([adminUser(1)], 60)),
    );

    expect(range()).toBe('1 – 25 of 60');

    await nextPage();

    expect(listUsers).toHaveBeenLastCalledWith({ role: undefined, page: 2, pageSize: 25 });
  });

  it('returns to page 1 when the role changes', async () => {
    const { nextPage, selectRole } = await setup(() => of(userPage([adminUser(1)], 60)));
    await nextPage();

    await selectRole('client');

    expect(listUsers).toHaveBeenLastCalledWith({ role: 'client', page: 1, pageSize: 25 });
  });

  it('hides pagination while there are no users', async () => {
    const { root } = await setup(() => of(userPage([])));

    expect(root.querySelector('fc-pagination')).toBeNull();
  });

  it('signs out and goes to /login', async () => {
    const { buttonNamed, stable, root } = await setup(() => of(userPage([])));

    buttonNamed('Sign out')?.click();
    await stable();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(Router).url).toBe('/login');
    // The label keeps the user that signed out instead of flashing empty.
    expect(root.querySelector('[data-fc-user]')?.textContent).toContain('Ada Admin');
  });

  it('ignores a second sign-out click while leaving', async () => {
    const { buttonNamed, stable } = await setup(() => of(userPage([])));

    buttonNamed('Sign out')?.click();
    buttonNamed('Sign out')?.click();
    await stable();

    expect(signOut).toHaveBeenCalledTimes(1);
  });
});
