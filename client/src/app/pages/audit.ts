import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError } from '../core/api.service';
import { AuditLog as AuditEntry, Paged } from '../core/models';
import { actionLabel } from '../core/format';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

interface AuditPage extends Paged<AuditEntry> {
  actions: string[];
}

@Component({
  selector: 'app-audit',
  standalone: true,
  imports: [FormsModule, ...UI],
  template: `
    <app-page-head title="Audit log" sub="A read-only record of important actions taken in the system.">
      <button type="button" class="btn btn-outline" [disabled]="loading()" (click)="load()">
        <app-icon name="refresh" [size]="17" /> Refresh
      </button>
    </app-page-head>

    <div class="toolbar">
      <label class="search-field">
        <app-icon name="search" [size]="17" />
        <input type="text" placeholder="Search user, action or details" [ngModel]="search()" (ngModelChange)="onSearch($event)" name="auditSearch" />
      </label>
      <label class="field field-inline">
        <span class="field-label">Action</span>
        <select [ngModel]="action()" (ngModelChange)="setAction($event)" name="auditAction">
          <option value="">All actions</option>
          @for (item of data()?.actions ?? []; track item) {
            <option [value]="item">{{ actionText(item) }}</option>
          }
        </select>
      </label>
    </div>

    <div class="card">
      @if (loading() && !data()) {
        <app-loading label="Loading audit activity…" />
      } @else if (data(); as d) {
        @if (!d.items.length) {
          <app-empty icon="shield" title="No audit entries found" message="Try a different search term or action filter." />
        } @else {
          <div class="table-wrap">
            <table class="data-table audit-table">
              <thead>
                <tr><th>Time</th><th>User</th><th>Action</th><th>Details</th><th>Record</th><th>IP address</th></tr>
              </thead>
              <tbody>
                @for (log of d.items; track log.id) {
                  <tr>
                    <td data-label="Time"><span class="nowrap">{{ log.created_at | fstamp }}</span></td>
                    <td data-label="User">
                      <span class="table-primary">{{ log.user_name || 'System' }}</span>
                      <span class="table-sub">{{ roleText(log.role) }}</span>
                    </td>
                    <td data-label="Action"><span class="action-tag">{{ actionText(log.action) }}</span></td>
                    <td data-label="Details"><span class="audit-details">{{ log.details || '—' }}</span></td>
                    <td data-label="Record">
                      @if (log.entity) { <span>{{ log.entity }}{{ log.entity_id ? ' #' + log.entity_id : '' }}</span> } @else { <span class="muted">—</span> }
                    </td>
                    <td data-label="IP address"><span class="muted nowrap">{{ log.ip || '—' }}</span></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <app-paginator [page]="d.page" [pages]="d.pages" [total]="d.total" [size]="15" (pageChange)="go($event)" />
        }
      }
    </div>
  `,
})
export class AuditLog implements OnInit {
  private api = inject(Api);
  private toast = inject(Toast);

  data = signal<AuditPage | null>(null);
  loading = signal(true);
  search = signal('');
  action = signal('');
  page = signal(1);
  private searchTimer: number | null = null;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.data.set(
        await this.api.get<AuditPage>('/admin/audit', {
          q: this.search(),
          action: this.action(),
          page: this.page(),
          size: 15,
        }),
      );
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The audit log could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  onSearch(value: string): void {
    this.search.set(value);
    if (this.searchTimer) window.clearTimeout(this.searchTimer);
    this.searchTimer = window.setTimeout(() => {
      this.page.set(1);
      void this.load();
    }, 280);
  }

  setAction(value: string): void {
    this.action.set(value);
    this.page.set(1);
    void this.load();
  }

  go(page: number): void {
    this.page.set(page);
    void this.load();
  }

  actionText(action: string): string {
    return actionLabel(action);
  }

  roleText(role: string | null): string {
    if (role === 'admin') return 'Administrator';
    if (role === 'employee') return 'Employee';
    return 'System';
  }
}
