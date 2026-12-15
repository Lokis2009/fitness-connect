import { Component, computed, effect, input, model } from '@angular/core';
import { MatPaginator, type PageEvent } from '@angular/material/paginator';

/**
 * Previous and next controls with the visible range and the total, on the Material paginator.
 * Pages are numbered from 1. Changing the page size returns to page 1. A page past the last one
 * (after the total shrinks) moves to the last page.
 */
@Component({
  selector: 'fc-pagination',
  imports: [MatPaginator],
  template: `
    <mat-paginator
      [attr.aria-label]="label()"
      [length]="total()"
      [pageIndex]="page() - 1"
      [pageSize]="pageSize()"
      [pageSizeOptions]="pageSizeOptions()"
      [hidePageSize]="pageSizeOptions().length === 0"
      (page)="onPage($event)"
    />
  `,
  host: { class: 'block' },
})
export class FcPagination {
  /** Number of items over all pages. */
  readonly total = input.required<number>();
  /** Current page, starting at 1. */
  readonly page = model(1);
  readonly pageSize = model(25);
  /** Sizes the user can choose from; empty hides the size selector. */
  readonly pageSizeOptions = input<readonly number[]>([]);
  /** Accessible name of the navigation. */
  readonly label = input('Pagination');

  private readonly lastPage = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));

  constructor() {
    // Keep the page in range when the total shrinks or the page size grows, for example after a filter.
    effect(() => {
      const last = this.lastPage();
      const page = this.page();
      if (page > last) {
        this.page.set(last);
      } else if (page < 1) {
        this.page.set(1);
      }
    });
  }

  protected onPage(event: PageEvent): void {
    if (event.pageSize !== this.pageSize()) {
      this.pageSize.set(event.pageSize);
      this.page.set(1);
      return;
    }
    this.page.set(event.pageIndex + 1);
  }
}
