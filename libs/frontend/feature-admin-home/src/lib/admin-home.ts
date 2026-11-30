import { formatDate } from '@angular/common';
import { Component, LOCALE_ID, computed, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { AuthService, type User } from '@fitness-connect/auth';
import { ApiClient, ApiError, type AdminUser, type Role } from '@fitness-connect/data-access';
import {
  FcAppShell,
  FcButton,
  FcFormField,
  FcHeading,
  FcPagination,
  FcSelect,
  FcStack,
  FcState,
  FcTable,
  type FcSelectOption,
  type FcTableColumn,
} from '@fitness-connect/ui';

const PAGE_SIZE = 25;

const ROLE_LABELS: Record<Role, string> = {
  client: 'Client',
  trainer: 'Trainer',
  admin: 'Admin',
};

/** `''` stands for all roles. */
type RoleFilter = Role | '';

const ROLE_OPTIONS: readonly FcSelectOption[] = [
  { value: '', label: 'All' },
  { value: 'client', label: 'Clients' },
  { value: 'trainer', label: 'Trainers' },
  { value: 'admin', label: 'Admins' },
];

/**
 * Admin landing page: the users of the platform in a read-only table, filtered by role and paged
 * (`GET /v1/admin/users`), inside the app shell with sign out.
 */
@Component({
  selector: 'fc-admin-home',
  imports: [
    FcAppShell,
    FcButton,
    FcFormField,
    FcHeading,
    FcPagination,
    FcSelect,
    FcStack,
    FcState,
    FcTable,
  ],
  template: `
    <fc-app-shell [userLabel]="userLabel()">
      <fc-button slot="actions" variant="secondary" (click)="signOut()">Sign out</fc-button>
      <fc-stack gap="lg">
        <fc-heading>Users</fc-heading>
        <fc-form-field label="Role">
          <fc-select [options]="roleOptions" [(value)]="role" />
        </fc-form-field>
        @if (forbidden()) {
          <fc-state variant="error" title="Not allowed">
            Your account is not allowed to view users.
          </fc-state>
        } @else {
          <fc-table
            label="Users"
            [columns]="columns"
            [rows]="rows()"
            [rowKey]="rowKey"
            [loading]="users.isLoading()"
            loadingMessage="Loading users…"
            [error]="errorMessage()"
            emptyMessage="No users match this filter"
            (retry)="users.reload()"
          />
          @if (showPagination()) {
            <fc-pagination label="Users pages" [total]="total()" [(page)]="page" [pageSize]="pageSize" />
          }
        }
      </fc-stack>
    </fc-app-shell>
  `,
})
export class AdminHome {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);

  protected readonly roleOptions = ROLE_OPTIONS;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly role = signal<RoleFilter>('');
  /** Back to page 1 whenever the role filter changes. */
  protected readonly page = linkedSignal({ source: this.role, computation: () => 1 });

  protected readonly users = rxResource({
    params: () => ({ role: this.role() || undefined, page: this.page(), pageSize: PAGE_SIZE }),
    stream: ({ params }) => this.api.listUsers(params),
  });

  protected readonly rows = computed(() => (this.users.hasValue() ? this.users.value().items : []));
  /** Last known total, so the pagination does not jump while the next page loads. */
  protected readonly total = linkedSignal<number | undefined, number>({
    source: () => (this.users.hasValue() ? this.users.value().total : undefined),
    computation: (total, previous) => total ?? previous?.value ?? 0,
  });
  private readonly errorStatus = computed(() => {
    const error = this.users.error();
    return error instanceof ApiError ? error.status : undefined;
  });
  protected readonly forbidden = computed(() => this.errorStatus() === 403);
  /**
   * A 401 means the session expired: the auth interceptor signs out and redirects to `/login`, so
   * it is not shown as a retryable error.
   */
  private readonly sessionEnded = computed(() => this.errorStatus() === 401);
  protected readonly errorMessage = computed(() =>
    this.users.error() && !this.sessionEnded()
      ? 'We could not load the users. Please try again.'
      : '',
  );
  protected readonly showPagination = computed(() => this.total() > 0 && !this.users.error());

  protected readonly columns: readonly FcTableColumn<AdminUser>[] = [
    { key: 'name', header: 'Name', value: (user) => user.displayName },
    { key: 'email', header: 'Email', value: (user) => user.email },
    { key: 'role', header: 'Role', value: (user) => ROLE_LABELS[user.role], badge: true },
    {
      key: 'created',
      header: 'Created',
      value: (user) => formatDate(user.createdAt, 'mediumDate', this.locale),
    },
  ];
  protected readonly rowKey = (user: AdminUser) => user.id;

  /**
   * The user captured when sign-out starts. Sign out clears the auth user before navigation to
   * `/login` finishes, so the shell keeps showing this user instead of an empty label.
   */
  private readonly signingOutUser = signal<User | null>(null);
  private signingOut = false;
  /**
   * The last signed-in user. When the session expires the auth interceptor clears the user before
   * its redirect to `/login` finishes, so the shell keeps this user instead of an empty label.
   */
  private readonly lastUser = linkedSignal<User | null, User | null>({
    source: this.auth.user,
    computation: (current, previous) => current ?? previous?.value ?? null,
  });
  protected readonly userLabel = computed(
    () => (this.signingOutUser() ?? this.lastUser())?.displayName ?? '',
  );

  protected async signOut(): Promise<void> {
    // A repeated click would start a second navigation that cancels the first.
    if (this.signingOut) {
      return;
    }
    this.signingOut = true;
    this.signingOutUser.set(this.auth.user());
    this.auth.signOut();
    let navigated = false;
    try {
      navigated = await this.router.navigateByUrl('/login');
    } finally {
      // The page stays when navigation fails, so stop showing the old user. A navigation that
      // was cancelled by a newer one (such as the 401 redirect) is still leaving the page.
      if (!navigated && !this.router.currentNavigation()) {
        this.signingOutUser.set(null);
        this.signingOut = false;
      }
    }
  }
}
