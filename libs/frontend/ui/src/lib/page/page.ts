import { Component, DestroyRef, computed, inject, input } from '@angular/core';
import { FC_APP_SHELL } from '../app-shell/app-shell';

export type FcPageAlign = 'center' | 'top';

const MAIN_CLASSES: Record<FcPageAlign, string> = {
  center: 'flex min-h-screen items-center justify-center bg-page p-4 text-ink',
  top: 'flex min-h-screen items-start justify-center bg-page px-form py-form text-ink',
};

const CONTENT_CLASSES: Record<FcPageAlign, string> = {
  center: 'contents',
  top: 'w-full max-w-column',
};

/**
 * Full-height page container. `center` (default) centers its content, as the login pages do.
 * `top` is for list pages: one content block at most `--container-column` wide, with 20 px side padding.
 * Inside `fc-app-shell` it takes over the `main` landmark from the shell and drops `min-h-screen`,
 * because the shell already fills the viewport.
 */
@Component({
  selector: 'fc-page',
  template: `
    <main [class]="mainClasses()">
      <div data-fc-page-content [class]="contentClasses()"><ng-content /></div>
    </main>
  `,
  host: { class: 'block' },
})
export class FcPage {
  /** `center` centers the content (login pages), `top` lays out a list page. */
  readonly align = input<FcPageAlign>('center');

  private readonly inAppShell: boolean;

  protected readonly mainClasses = computed(() => {
    const classes = MAIN_CLASSES[this.align()];
    return this.inAppShell ? classes.replace('min-h-screen ', '') : classes;
  });
  protected readonly contentClasses = computed(() => CONTENT_CLASSES[this.align()]);

  constructor() {
    const shell = inject(FC_APP_SHELL, { optional: true });
    this.inAppShell = shell !== null;
    if (shell) {
      inject(DestroyRef).onDestroy(shell.registerPage());
    }
  }
}
