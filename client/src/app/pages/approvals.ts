import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import { LeaveRequest, Paged, RequestCounts } from '../core/models';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';
import { ReviewDialogComponent } from '../shared/review-dialog';

interface ApprovalPage extends Paged<LeaveRequest> {
  counts: RequestCounts;
  maxConcurrentLeave: number;
}

@Component({
  selector: 'app-approvals',
  standalone: true,
  imports: [FormsModule, RouterLink, ...UI, ReviewDialogComponent],
  template: `
    <app-page-head
      title="Approvals"
      [sub]="session.role() === 'admin' ? 'Review leave requests from across the company.' : 'Review leave requests from your direct team.'"
    >
      <a class="btn btn-outline" routerLink="/calendar"><app-icon name="calendar" [size]="17" /> Team calendar</a>
    </app-page-head>

    <div class="toolbar">
      <div class="chip-row">
        @for (tab of tabs; track tab.value) {
          <button type="button" class="chip" [class.chip-active]="status() === tab.value" (click)="setStatus(tab.value)">
            {{ tab.label }}
            @if (data(); as d) { <span class="chip-count">{{ countFor(tab.value) }}</span> }
          </button>
        }
      </div>
      <label class="search-field">
        <app-icon name="search" [size]="17" />
        <input
          type="text"
          placeholder="Search employee, leave type or reason"
          [ngModel]="search()"
          (ngModelChange)="onSearch($event)"
          name="search"
        />
      </label>
    </div>

    @if (data(); as d) {
      <div class="toolbar-note">
        <app-icon name="shield" [size]="15" />
        @if (d.maxConcurrentLeave) {
          <span>Approvals are blocked when more than {{ d.maxConcurrentLeave }} team members would be on leave at the same time.</span>
        } @else {
          <span>Team overlaps are shown for context. No concurrent leave limit is currently set.</span>
        }
      </div>
    }

    <div class="card">
      @if (loading() && !data()) {
        <app-loading label="Loading approval queue…" />
      } @else if (data(); as d) {
        @if (!d.items.length) {
          <app-empty
            icon="checkCircle"
            [title]="status() === 'pending' ? 'No requests waiting' : 'No requests found'"
            [message]="status() === 'pending' ? 'Your approval queue is clear.' : 'Try a different status or search term.'"
          />
        } @else {
          <div class="table-wrap">
            <table class="data-table approval-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Leave</th>
                  <th>Dates</th>
                  <th>Days</th>
                  <th>Coverage</th>
                  <th>Status</th>
                  <th class="th-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (request of d.items; track request.id) {
                  <tr>
                    <td data-label="Employee">
                      <span class="person-cell">
                        <app-avatar [name]="request.user_name || ''" [size]="32" />
                        <span>
                          <a class="table-primary" [routerLink]="['/requests', request.id]">{{ request.user_name }}</a>
                          <span class="table-sub">{{ request.employee_no }}{{ request.department ? ' · ' + request.department : '' }}</span>
                        </span>
                      </span>
                    </td>
                    <td data-label="Leave">
                      <span class="table-primary"><i class="type-dot" [style.background]="request.type_color"></i>{{ request.type_name }}</span>
                      <span class="table-sub">Filed {{ request.submitted_at | fdate }}</span>
                    </td>
                    <td data-label="Dates">{{ request.start_date | frange: request.end_date }}</td>
                    <td data-label="Days">{{ request.working_days | days }}</td>
                    <td data-label="Coverage">
                      @if (request.teamConflicts?.length) {
                        <span class="conflict-flag"><app-icon name="alert" [size]="13" /> {{ request.teamConflicts!.length }} overlap</span>
                      } @else {
                        <span class="muted">Clear</span>
                      }
                    </td>
                    <td data-label="Status"><app-status [status]="request.status" /></td>
                    <td data-label="Actions" class="td-actions">
                      @if (request.status === 'pending') {
                        <button type="button" class="btn btn-primary btn-sm" (click)="openReview(request)">Review</button>
                      }
                      <a class="btn btn-ghost btn-sm" [routerLink]="['/requests', request.id]">View</a>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <app-paginator [page]="d.page" [pages]="d.pages" [total]="d.total" [size]="10" (pageChange)="go($event)" />
        }
      }
    </div>

    <app-review-dialog
      [open]="reviewOpen()"
      [request]="reviewTarget()"
      (decided)="onDecided()"
      (closed)="closeReview()"
    />
  `,
})
export class Approvals implements OnInit, OnDestroy {
  readonly session = inject(Session);
  private api = inject(Api);
  private toast = inject(Toast);
  private route = inject(ActivatedRoute);

  readonly tabs = [
    { value: '', label: 'All' },
    { value: 'pending', label: 'Pending' },
    { value: 'approved', label: 'Approved' },
    { value: 'rejected', label: 'Rejected' },
  ];

  data = signal<ApprovalPage | null>(null);
  loading = signal(true);
  status = signal('');
  search = signal('');
  page = signal(1);
  reviewOpen = signal(false);
  reviewTarget = signal<LeaveRequest | null>(null);
  private searchTimer: number | null = null;
  private refreshTimer: number | null = null;

  async ngOnInit(): Promise<void> {
    const q = this.route.snapshot.queryParamMap.get('q');
    if (q) this.search.set(q);
    await this.load();
    this.refreshTimer = window.setInterval(() => {
      if (!this.reviewOpen() && !this.loading()) void this.load(true);
    }, 60_000);
  }

  ngOnDestroy(): void {
    if (this.refreshTimer) window.clearInterval(this.refreshTimer);
    if (this.searchTimer) window.clearTimeout(this.searchTimer);
  }

  countFor(value: string): number {
    const counts = this.data()?.counts;
    if (!counts) return 0;
    if (value === 'pending') return counts.pending;
    if (value === 'approved') return counts.approved;
    if (value === 'rejected') return counts.rejected;
    return counts.all;
  }

  setStatus(value: string): void {
    if (this.status() === value) return;
    this.status.set(value);
    this.page.set(1);
    void this.load();
  }

  onSearch(value: string): void {
    this.search.set(value);
    if (this.searchTimer) window.clearTimeout(this.searchTimer);
    this.searchTimer = window.setTimeout(() => {
      this.page.set(1);
      void this.load();
    }, 280);
  }

  go(page: number): void {
    this.page.set(page);
    void this.load();
  }

  private async load(silent = false): Promise<void> {
    if (!silent) this.loading.set(true);
    try {
      this.data.set(
        await this.api.get<ApprovalPage>('/admin/requests', {
          status: this.status(),
          q: this.search(),
          page: this.page(),
          size: 10,
        }),
      );
    } catch (err) {
      if (!silent) this.toast.error(err instanceof ApiError ? err.message : 'The approval queue could not be loaded.');
    } finally {
      if (!silent) this.loading.set(false);
    }
  }

  openReview(request: LeaveRequest): void {
    this.reviewTarget.set(request);
    this.reviewOpen.set(true);
  }

  closeReview(): void {
    this.reviewOpen.set(false);
    this.reviewTarget.set(null);
  }

  async onDecided(): Promise<void> {
    this.closeReview();
    await this.load();
    await this.session.refresh();
  }
}
