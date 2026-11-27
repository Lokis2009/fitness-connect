import { Component, InjectionToken, computed, forwardRef, input, signal } from '@angular/core';

/** What `fc-page` needs from an `fc-app-shell` around it. */
export interface FcAppShellContext {
  /** Tells the shell a page inside it owns the `main` landmark. Returns the function that undoes it. */
  registerPage(): () => void;
}

export const FC_APP_SHELL = new InjectionToken<FcAppShellContext>('FC_APP_SHELL');

/**
 * Frame of a signed-in page: a header with the brand name, the user label and a slot for actions
 * such as sign out (`<fc-button slot="actions">`), and a content area for the page.
 * The content area is the `main` landmark, unless an `fc-page` inside it renders its own `main`.
 */
@Component({
  selector: 'fc-app-shell',
  template: `
    <header
      class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line-card bg-surface px-4 py-2"
    >
      <span data-fc-brand class="font-brand text-wordmark text-ink">{{ brand() }}</span>
      <div class="flex min-w-0 items-center gap-4">
        @if (userLabel()) {
          <span data-fc-user class="min-w-0 truncate text-caption text-ink-muted">{{ userLabel() }}</span>
        }
        <ng-content select="[slot=actions]" />
      </div>
    </header>
    <!-- A div with a role, not <main>: an fc-page inside renders the main element itself. -->
    <div data-fc-shell-content class="mx-auto w-full min-w-0 max-w-5xl flex-1 p-4" [attr.role]="contentRole()">
      <ng-content />
    </div>
  `,
  host: { class: 'flex min-h-screen flex-col bg-page text-ink' },
  providers: [{ provide: FC_APP_SHELL, useExisting: forwardRef(() => FcAppShell) }],
})
export class FcAppShell implements FcAppShellContext {
  readonly brand = input('fit-connect');
  readonly userLabel = input('');

  private readonly pages = signal(0);
  protected readonly contentRole = computed(() => (this.pages() > 0 ? null : 'main'));

  registerPage(): () => void {
    this.pages.update((count) => count + 1);
    return () => this.pages.update((count) => count - 1);
  }
}
