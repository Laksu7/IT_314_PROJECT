import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import { LeaveRequest, RequestPage } from '../core/models';
import { downloadCsv, todayStamp } from '../core/download';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

@Component({
  selector: 'app-requests',
  standalone: true,
  imports: [FormsModule, RouterLink, ...UI],
  template: `
    <app-page-head title="My leave requests" sub="Track every application, from submission to decision.">
      <button type="button" class="btn btn-outline" [disabled]="exporting()" (click)="exportCsv()">
        @if (exporting()) { <span class="btn-spinner"></span> } @else { <app-icon name="download" [size]="17" /> }
        Export CSV
      </button>
      <a class="btn btn-primary" routerLink="/apply"><app-icon name="plus" [size]="17" /> Apply for leave</a>
    </app-page-head>

    <div class="toolbar">
      <div class="chip-row">
        @for (tab of tabs; track tab.value) {
          <button
            type="button"
            class="chip"
            [class.chip-active]="status() === tab.value"
            (click)="setStatus(tab.value)"
          >
            {{ tab.label }}
            @if (data(); as d) {
              <span class="chip-count">{{ countFor(tab.value) }}</span>
            }
          </button>
        }
      </div>
      <label class="search-field">
        <app-icon name="search" [size]="17" />
        <input
          type="text"
          placeholder="Search leave type, reason or status"
          [ngModel]="search()"
          (ngModelChange)="onSearch($event)"
          name="search"
        />
      </label>
    </div>

    <div class="card">
      @if (loading() && !data()) {
        <app-loading label="Loading your requests…" />
      } @else if (data(); as d) {
        @if (!d.items.length) {
          <app-empty
            icon="file"
            title="No leave requests found"
            [message]="status() || search() ? 'Try a different status or search term.' : 'Submit your first leave request to get started.'"
          >
            <a class="btn btn-primary btn-sm" routerLink="/apply">Apply for leave</a>
          </app-empty>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Dates</th>
                  <th>Working days</th>
                  <th>Date filed</th>
                  <th>Status</th>
                  <th class="th-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (request of d.items; track request.id) {
                  <tr>
                    <td data-label="Request">
                      <a class="table-primary" [routerLink]="['/requests', request.id]">
                        <i class="type-dot" [style.background]="request.type_color"></i>
                        {{ request.type_name }}
                      </a>
                      <span class="table-sub">Request #{{ request.id }}</span>
                    </td>
                    <td data-label="Dates">{{ request.start_date | frange: request.end_date }}</td>
                    <td data-label="Working days">{{ request.working_days | days }}</td>
                    <td data-label="Date filed">{{ request.submitted_at | fdate }}</td>
                    <td data-label="Status"><app-status [status]="request.status" /></td>
                    <td data-label="Actions" class="td-actions">
                      <a class="btn btn-ghost btn-sm" [routerLink]="['/requests', request.id]">View</a>
                      @if (request.status === 'pending') {
                        <button type="button" class="btn btn-ghost btn-sm danger-text" (click)="askCancel(request)">Cancel</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <app-paginator
            [page]="d.page"
            [pages]="d.pages"
            [total]="d.total"
            [size]="8"
            (pageChange)="go($event)"
          />
        }
      }
    </div>

    <app-confirm
      [open]="!!cancelTarget()"
      title="Cancel leave request"
      [message]="cancelMessage()"
      confirmLabel="Cancel request"
      tone="danger"
      [busy]="cancelBusy()"
      (confirmed)="cancelRequest()"
      (closed)="cancelTarget.set(null)"
    />
  `,
})
export class MyRequests implements OnInit {
  private api = inject(Api);
  private toast = inject(Toast);
  private session = inject(Session);

  readonly tabs = [
    { value: '', label: 'All' },
    { value: 'pending', label: 'Pending' },
    { value: 'approved', label: 'Approved' },
    { value: 'rejected', label: 'Rejected' },
    { value: 'cancelled', label: 'Cancelled' },
  ];

  data = signal<RequestPage | null>(null);
  loading = signal(true);
  status = signal('');
  search = signal('');
  page = signal(1);
  cancelTarget = signal<LeaveRequest | null>(null);
  cancelBusy = signal(false);
  exporting = signal(false);
  private searchTimer: number | null = null;

  cancelMessage = () => {
    const request = this.cancelTarget();
    return request
      ? `Cancel your ${request.type_name} request for ${request.start_date} to ${request.end_date}? The reserved days will be returned to your available credits.`
      : '';
  };

  ngOnInit(): void {
    void this.load();
  }

  countFor(value: string): number {
    const counts = this.data()?.counts;
    if (!counts) return 0;
    if (value === 'pending') return counts.pending;
    if (value === 'approved') return counts.approved;
    if (value === 'rejected') return counts.rejected;
    if (value === 'cancelled') return counts.cancelled;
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

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.data.set(
        await this.api.get<RequestPage>('/me/requests', {
          status: this.status(),
          q: this.search(),
          page: this.page(),
          size: 8,
        }),
      );
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Your requests could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  async exportCsv(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      const all: LeaveRequest[] = [];
      let page = 1;
      for (;;) {
        const data = await this.api.get<RequestPage>('/me/requests', { status: '', q: '', page, size: 30 });
        all.push(...data.items);
        if (page >= data.pages) break;
        page += 1;
      }
      downloadCsv(
        `my-leave-requests-${todayStamp()}`,
        ['Request No.', 'Leave Type', 'Start', 'End', 'Working Days', 'Status', 'Reason', 'Filed', 'Reviewed By', 'Reviewer Note'],
        all.map((r) => [
          r.id, r.type_name || '', r.start_date, r.end_date, r.working_days, r.status,
          r.reason, String(r.submitted_at).slice(0, 10), r.reviewer_name || '', r.review_comment || '',
        ]),
      );
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The export could not be created.');
    } finally {
      this.exporting.set(false);
    }
  }

  askCancel(request: LeaveRequest): void {
    this.cancelTarget.set(request);
  }

  async cancelRequest(): Promise<void> {
    const request = this.cancelTarget();
    if (!request || this.cancelBusy()) return;
    this.cancelBusy.set(true);
    try {
      await this.api.post(`/me/requests/${request.id}/cancel`);
      this.toast.success('Leave request cancelled.');
      this.cancelTarget.set(null);
      await this.load();
      await this.session.refresh();
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The request could not be cancelled.');
    } finally {
      this.cancelBusy.set(false);
    }
  }
}
