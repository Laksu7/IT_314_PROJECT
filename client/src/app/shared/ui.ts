import {
  Component,
  Pipe,
  PipeTransform,
  computed,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ICONS } from '../core/icons';
import {
  fmtDate,
  fmtDateTime,
  fmtRange,
  initials as initialsOf,
  money,
  roleLabel,
  statusLabel,
  timeAgo,
} from '../core/format';
import { Toast } from '../core/toast.service';

/* ------------------------------------------------------------------- icon */
@Component({
  selector: 'app-icon',
  standalone: true,
  template: `<svg
    [attr.width]="size()"
    [attr.height]="size()"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    [attr.stroke-width]="stroke()"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    [innerHTML]="html()"
  ></svg>`,
})
export class IconComponent {
  name = input('info');
  size = input(20);
  stroke = input(1.7);
  private sanitizer = inject(DomSanitizer);
  html = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(ICONS[this.name()] ?? ICONS['info']),
  );
}

/* ------------------------------------------------------------------ pipes */
@Pipe({ name: 'fdate', standalone: true })
export class FDatePipe implements PipeTransform {
  transform(value: string | null | undefined, mode: 'long' | 'short' | 'numeric' = 'long'): string {
    return fmtDate(value, mode);
  }
}

@Pipe({ name: 'frange', standalone: true })
export class FRangePipe implements PipeTransform {
  transform(start: string | null | undefined, end: string | null | undefined): string {
    return fmtRange(start, end);
  }
}

@Pipe({ name: 'fstamp', standalone: true })
export class FStampPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return fmtDateTime(value);
  }
}

@Pipe({ name: 'money', standalone: true })
export class MoneyPipe implements PipeTransform {
  transform(value: number | string | null | undefined, decimals = false): string {
    return money(value, decimals);
  }
}

@Pipe({ name: 'ago', standalone: true })
export class AgoPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return timeAgo(value);
  }
}

@Pipe({ name: 'days', standalone: true })
export class DaysPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    const n = Number(value) || 0;
    return `${n} ${n === 1 ? 'day' : 'days'}`;
  }
}

@Pipe({ name: 'initials', standalone: true })
export class InitialsPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return initialsOf(value);
  }
}

/* -------------------------------------------------------------- page head */
@Component({
  selector: 'app-page-head',
  standalone: true,
  template: `
    <div class="page-head">
      <div class="page-head-copy">
        <h1 class="page-title">{{ title() }}</h1>
        @if (sub()) {
          <p class="page-sub">{{ sub() }}</p>
        }
      </div>
      <div class="page-actions"><ng-content /></div>
    </div>
  `,
})
export class PageHeadComponent {
  title = input.required<string>();
  sub = input('');
}

/* ---------------------------------------------------------------- badges */
@Component({
  selector: 'app-status',
  standalone: true,
  template: `<span [class]="'badge badge-' + tone()">{{ label() }}</span>`,
})
export class StatusBadgeComponent {
  status = input.required<string>();
  label = computed(() => {
    const value = this.status();
    if (value === 'active') return 'Active';
    if (value === 'inactive') return 'Inactive';
    if (value === 'draft') return 'Draft';
    if (value === 'finalized') return 'Finalized';
    if (value === 'paid') return 'Paid';
    return statusLabel(value);
  });
  tone = computed(() => {
    const allowed = ['pending', 'approved', 'rejected', 'cancelled', 'active', 'inactive', 'draft', 'finalized', 'paid'];
    return allowed.includes(this.status()) ? this.status() : 'neutral';
  });
}

@Component({
  selector: 'app-role',
  standalone: true,
  template: `<span [class]="'role-badge role-' + role()">{{ label() }}</span>`,
})
export class RoleBadgeComponent {
  role = input.required<string>();
  label = computed(() => roleLabel(this.role()));
}

/* ---------------------------------------------------------------- avatar */
@Component({
  selector: 'app-avatar',
  standalone: true,
  template: `<span
    class="avatar"
    [style.width.px]="size()"
    [style.height.px]="size()"
    [style.font-size.px]="size() >= 48 ? 16 : size() >= 36 ? 13 : 11"
    [attr.title]="name()"
    >{{ initials() }}</span
  >`,
})
export class AvatarComponent {
  name = input('');
  size = input(36);
  initials = computed(() => initialsOf(this.name()));
}

/* ------------------------------------------------------------- empty/loading */
@Component({
  selector: 'app-empty',
  standalone: true,
  imports: [IconComponent],
  template: `
    <div class="empty-state">
      <span class="empty-icon"><app-icon [name]="icon()" [size]="30" /></span>
      <h3>{{ title() }}</h3>
      @if (message()) { <p>{{ message() }}</p> }
      <div class="empty-action"><ng-content /></div>
    </div>
  `,
})
export class EmptyStateComponent {
  title = input.required<string>();
  message = input('');
  icon = input('file');
}

@Component({
  selector: 'app-loading',
  standalone: true,
  template: `
    <div class="loading-state">
      <span class="spinner" aria-hidden="true"></span>
      <span>{{ label() }}</span>
    </div>
  `,
})
export class LoadingComponent {
  label = input('Loading…');
}

/* --------------------------------------------------------------- paginator */
@Component({
  selector: 'app-paginator',
  standalone: true,
  imports: [IconComponent],
  template: `
    @if (total() > 0) {
      <div class="paginator">
        <span class="paginator-info">Showing {{ from() }}–{{ to() }} of {{ total() }}</span>
        @if (pages() > 1) {
          <div class="paginator-controls">
            <button
              type="button"
              class="icon-btn"
              [disabled]="page() <= 1"
              (click)="go(page() - 1)"
              aria-label="Previous page"
            >
              <app-icon name="chevronLeft" [size]="17" />
            </button>
            @for (n of numbers(); track n) {
              <button type="button" class="page-btn" [class.page-btn-active]="n === page()" (click)="go(n)">
                {{ n }}
              </button>
            }
            <button
              type="button"
              class="icon-btn"
              [disabled]="page() >= pages()"
              (click)="go(page() + 1)"
              aria-label="Next page"
            >
              <app-icon name="chevronRight" [size]="17" />
            </button>
          </div>
        }
      </div>
    }
  `,
})
export class PaginatorComponent {
  page = input(1);
  pages = input(1);
  total = input(0);
  size = input(10);
  pageChange = output<number>();

  from = computed(() => (this.total() ? (this.page() - 1) * this.size() + 1 : 0));
  to = computed(() => Math.min(this.total(), this.page() * this.size()));
  numbers = computed(() => {
    const total = this.pages();
    const current = this.page();
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const start = Math.max(1, Math.min(total - 4, current - 2));
    return Array.from({ length: 5 }, (_, i) => start + i);
  });

  go(target: number): void {
    if (target < 1 || target > this.pages() || target === this.page()) return;
    this.pageChange.emit(target);
  }
}

/* ------------------------------------------------------------------- modal */
type ModalSize = 'sm' | 'md' | 'lg';

@Component({
  selector: 'app-modal',
  standalone: true,
  imports: [IconComponent],
  template: `
    @if (open()) {
      <div class="modal-backdrop" (click)="close()">
        <div
          [class]="'modal-panel modal-' + size()"
          role="dialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
        >
          <div class="modal-head">
            <div>
              <h2>{{ title() }}</h2>
              @if (subtitle()) { <p>{{ subtitle() }}</p> }
            </div>
            <button type="button" class="icon-btn" (click)="close()" aria-label="Close">
              <app-icon name="x" [size]="18" />
            </button>
          </div>
          <div class="modal-body"><ng-content /></div>
          <div class="modal-foot"><ng-content select="[modalFooter]" /></div>
        </div>
      </div>
    }
  `,
})
export class ModalComponent {
  open = input(false);
  title = input('');
  subtitle = input('');
  size = input<ModalSize>('md');
  closed = output<void>();

  constructor() {
    effect((onCleanup) => {
      if (!this.open()) return;
      document.body.classList.add('modal-open');
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape') this.close();
      };
      document.addEventListener('keydown', onKey);
      onCleanup(() => {
        document.body.classList.remove('modal-open');
        document.removeEventListener('keydown', onKey);
      });
    });
  }

  close(): void {
    this.closed.emit();
  }
}

@Component({
  selector: 'app-confirm',
  standalone: true,
  imports: [ModalComponent, IconComponent],
  template: `
    <app-modal
      [open]="open()"
      [title]="title()"
      [size]="'sm'"
      (closed)="closed.emit()"
    >
      <div class="confirm-body">
        <span [class]="'confirm-icon ' + (tone() === 'danger' ? 'confirm-danger' : '')">
          <app-icon [name]="tone() === 'danger' ? 'alert' : 'info'" [size]="22" />
        </span>
        <p>{{ message() }}</p>
      </div>
      <div modalFooter class="modal-actions">
        <button type="button" class="btn btn-outline" (click)="closed.emit()">Cancel</button>
        <button
          type="button"
          [class]="tone() === 'danger' ? 'btn btn-danger' : 'btn btn-primary'"
          [disabled]="busy()"
          (click)="confirmed.emit()"
        >
          @if (busy()) { <span class="btn-spinner"></span> }
          {{ confirmLabel() }}
        </button>
      </div>
    </app-modal>
  `,
})
export class ConfirmDialogComponent {
  open = input(false);
  title = input('Please confirm');
  message = input('Are you sure you want to continue?');
  confirmLabel = input('Confirm');
  tone = input<'primary' | 'danger'>('primary');
  busy = input(false);
  confirmed = output<void>();
  closed = output<void>();
}

/* ------------------------------------------------------------------ toasts */
@Component({
  selector: 'app-toast-host',
  standalone: true,
  imports: [IconComponent],
  template: `
    <div class="toast-stack" aria-live="polite">
      @for (item of toast.items(); track item.id) {
        <div [class]="'toast toast-' + item.kind">
          <app-icon
            [name]="item.kind === 'success' ? 'checkCircle' : item.kind === 'error' ? 'alertCircle' : 'info'"
            [size]="19"
          />
          <span class="toast-text">{{ item.message }}</span>
          <button type="button" class="toast-close" (click)="toast.remove(item.id)" aria-label="Dismiss">
            <app-icon name="x" [size]="15" />
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastHostComponent {
  toast = inject(Toast);
}

export const UI = [
  IconComponent,
  PageHeadComponent,
  StatusBadgeComponent,
  RoleBadgeComponent,
  AvatarComponent,
  EmptyStateComponent,
  LoadingComponent,
  PaginatorComponent,
  ModalComponent,
  ConfirmDialogComponent,
  FDatePipe,
  FRangePipe,
  FStampPipe,
  MoneyPipe,
  AgoPipe,
  DaysPipe,
  InitialsPipe,
];
