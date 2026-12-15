import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import { downloadCsv, todayStamp } from '../core/download';
import {
  AdminMeta,
  BalanceReportItem,
  MetaDepartment,
  ReportData,
  ReportEmployeeRow,
  ReportTypeRow,
} from '../core/models';
import { monthName, percent as formatPercent } from '../core/format';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

type ReportTab = 'summary' | 'balances';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [FormsModule, ...UI],
  template: `
    <app-page-head
      title="Leave reports"
      [sub]="session.role() === 'admin' ? 'Company-wide leave activity and balances.' : 'Leave activity and balances for your team.'"
    >
      <button type="button" class="btn btn-outline" (click)="exportCsv('requests')"><app-icon name="download" [size]="17" /> Requests CSV</button>
      <button type="button" class="btn btn-outline" (click)="exportCsv('balances')"><app-icon name="download" [size]="17" /> Balances CSV</button>
    </app-page-head>

    <div class="card report-filters">
      <div class="chip-row">
        <button type="button" class="chip" [class.chip-active]="tab() === 'summary'" (click)="tab.set('summary')">Summary</button>
        <button type="button" class="chip" [class.chip-active]="tab() === 'balances'" (click)="tab.set('balances')">Leave balances</button>
      </div>
      <div class="filter-row">
        <label class="field field-inline">
          <span class="field-label">Year</span>
          <select [ngModel]="year()" (ngModelChange)="setYear($event)" name="year">
            @for (option of yearOptions; track option) { <option [ngValue]="option">{{ option }}</option> }
          </select>
        </label>
        @if (session.role() === 'admin') {
          <label class="field field-inline">
            <span class="field-label">Department</span>
            <select [ngModel]="department()" (ngModelChange)="setDepartment($event)" name="department">
              <option value="">All departments</option>
              @for (dept of departments(); track dept.id) { <option [value]="dept.name">{{ dept.name }}</option> }
            </select>
          </label>
        }

      </div>
    </div>

    @if (loading()) {
      <app-loading label="Preparing reports…" />
    } @else if (error()) {
      <div class="card card-pad">
        <app-empty icon="alertCircle" title="Reports unavailable" [message]="error()">
          <button type="button" class="btn btn-outline btn-sm" (click)="load()">Try again</button>
        </app-empty>
      </div>
    } @else if (report(); as r) {
      @if (tab() === 'summary') {
        <div class="report-meta-line">
          <span>{{ r.scope }} · {{ r.department }} · {{ r.year }}</span>
          <span>{{ r.totals.activeEmployees }} active of {{ r.totals.employees }} employees</span>
        </div>

        <div class="stat-grid">
          <article class="stat-card">
            <span class="stat-icon"><app-icon name="file" [size]="19" /></span>
            <div><strong>{{ r.totals.requests }}</strong><span>Total requests</span></div>
            <span class="stat-note">{{ r.totals.pending }} pending</span>
          </article>
          <article class="stat-card">
            <span class="stat-icon"><app-icon name="checkCircle" [size]="19" /></span>
            <div><strong>{{ r.totals.approved }}</strong><span>Approved</span></div>
            <span class="stat-note">{{ r.totals.rejected }} rejected</span>
          </article>
          <article class="stat-card">
            <span class="stat-icon"><app-icon name="chart" [size]="19" /></span>
            <div><strong>{{ percent(r.totals.approvalRate) }}</strong><span>Approval rate</span></div>
            <span class="stat-note">Of decided requests</span>
          </article>
          <article class="stat-card">
            <span class="stat-icon"><app-icon name="calendar" [size]="19" /></span>
            <div><strong>{{ r.totals.approvedDays }}</strong><span>Approved leave days</span></div>
            <span class="stat-note">{{ r.totals.pendingDays }} days pending</span>
          </article>
        </div>

        <div class="report-columns">
          <section class="card">
            <div class="card-head">
              <div><h2 class="card-title">Leave by type</h2><p class="card-sub">Approved and pending working days.</p></div>
            </div>
            @if (!r.byType.length) {
              <div class="quiet-empty"><p>No leave requests recorded for this period.</p></div>
            } @else {
              <div class="report-bars">
                @for (type of r.byType; track type.id) {
                  <div class="report-bar-row">
                    <span class="report-bar-label"><i class="type-dot" [style.background]="type.color"></i>{{ type.name }}</span>
                    <div class="report-bar-track">
                      <span class="report-bar-used" [style.width.%]="barWidth(type)"></span>
                    </div>
                    <span class="report-bar-value">{{ type.approvedDays }} days</span>
                    <span class="report-bar-sub">{{ type.requests }} requests</span>
                  </div>
                }
              </div>
            }
          </section>

          <section class="card">
            <div class="card-head">
              <div><h2 class="card-title">Monthly activity</h2><p class="card-sub">Leave starting in each month of {{ r.year }}.</p></div>
            </div>
            <div class="table-wrap">
              <table class="data-table compact-table">
                <thead><tr><th>Month</th><th>Approved</th><th>Pending</th><th>Rejected</th><th>Days</th></tr></thead>
                <tbody>
                  @for (month of r.byMonth; track month.month) {
                    <tr>
                      <td data-label="Month">{{ monthName(month.month) }}</td>
                      <td data-label="Approved">{{ month.approved }}</td>
                      <td data-label="Pending">{{ month.pending }}</td>
                      <td data-label="Rejected">{{ month.rejected }}</td>
                      <td data-label="Days">{{ month.approvedDays }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <section class="card">
          <div class="card-head">
            <div><h2 class="card-title">Employee summary</h2><p class="card-sub">Approved leave days per employee for {{ r.year }}.</p></div>
            <button type="button" class="card-link" (click)="exportCsv('departments')"><app-icon name="download" [size]="15" /> Department CSV</button>
          </div>
          @if (!r.byEmployee.length) {
            <div class="quiet-empty"><p>No employees in this scope.</p></div>
          } @else {
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Employee</th><th>Department</th><th>Approved</th><th>Pending</th><th>Rejected</th><th>Approved days</th></tr></thead>
                <tbody>
                  @for (employee of r.byEmployee; track employee.id) {
                    <tr>
                      <td data-label="Employee">
                        <span class="table-primary">{{ employee.name }}</span>
                        <span class="table-sub">{{ employee.employeeNo }}</span>
                      </td>
                      <td data-label="Department">{{ employee.department }}</td>
                      <td data-label="Approved">{{ employee.approved }}</td>
                      <td data-label="Pending">{{ employee.pending }}</td>
                      <td data-label="Rejected">{{ employee.rejected }}</td>
                      <td data-label="Approved days"><strong>{{ employee.days }}</strong></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>

        @if (r.byDepartment.length) {
          <section class="card">
            <div class="card-head">
              <div><h2 class="card-title">Department breakdown</h2><p class="card-sub">Leave volume by department in {{ r.year }}.</p></div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Department</th><th>Employees</th><th>Requests</th><th>Approved days</th><th>Pending requests</th></tr></thead>
                <tbody>
                  @for (dept of r.byDepartment; track dept.name) {
                    <tr>
                      <td data-label="Department"><span class="table-primary">{{ dept.name }}</span></td>
                      <td data-label="Employees">{{ dept.employees }}</td>
                      <td data-label="Requests">{{ dept.requests }}</td>
                      <td data-label="Approved days">{{ dept.approvedDays }}</td>
                      <td data-label="Pending">{{ dept.pending }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }
      } @else {
        <section class="card">
          <div class="card-head balances-head">
            <div>
              <h2 class="card-title">Leave balances</h2>
              <p class="card-sub">{{ r.scope }} · {{ r.year }} · Active employees only</p>
            </div>
            <label class="search-field">
              <app-icon name="search" [size]="16" />
              <input type="text" placeholder="Search employee or leave type" [ngModel]="balanceSearch()" (ngModelChange)="balanceSearch.set($event)" name="balanceSearch" />
            </label>
          </div>
          @if (!balanceRows().length) {
            <app-empty icon="search" title="No balance records" message="No leave balances match the current filters." />
          } @else {
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Employee</th><th>Department</th><th>Leave type</th><th>Entitled</th><th>Used</th><th>Pending</th><th>Available</th></tr></thead>
                <tbody>
                  @for (item of balanceRows(); track item.employeeId + '-' + item.typeId) {
                    <tr>
                      <td data-label="Employee">
                        <span class="table-primary">{{ item.name }}</span>
                        <span class="table-sub">{{ item.employeeNo }}</span>
                      </td>
                      <td data-label="Department">{{ item.department }}</td>
                      <td data-label="Leave type"><span class="table-primary"><i class="type-dot" [style.background]="item.color"></i>{{ item.leaveType }}</span></td>
                      <td data-label="Entitled">{{ item.entitled }}</td>
                      <td data-label="Used">{{ item.used }}</td>
                      <td data-label="Pending">{{ item.pending }}</td>
                      <td data-label="Available"><strong>{{ item.available }}</strong></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }
    }
  `,
})
export class Reports implements OnInit {
  readonly session = inject(Session);
  private api = inject(Api);
  private toast = inject(Toast);

  readonly yearOptions = [new Date().getFullYear(), new Date().getFullYear() - 1, new Date().getFullYear() - 2, new Date().getFullYear() - 3];
  tab = signal<ReportTab>('summary');
  year = signal(new Date().getFullYear());
  scope = signal('all');
  department = signal('');
  departments = signal<MetaDepartment[]>([]);
  report = signal<ReportData | null>(null);
  balances = signal<BalanceReportItem[]>([]);
  loading = signal(true);
  error = signal('');
  balanceSearch = signal('');

  balanceRows = computed(() => {
    const term = this.balanceSearch().trim().toLowerCase();
    if (!term) return this.balances();
    return this.balances().filter((item) =>
      [item.name, item.employeeNo, item.department, item.leaveType].some((value) =>
        String(value).toLowerCase().includes(term),
      ),
    );
  });

  async ngOnInit(): Promise<void> {
    if (this.session.role() === 'admin') {
      try {
        const meta = await this.api.get<AdminMeta>('/admin/meta');
        this.departments.set(meta.departments);
      } catch {
        /* The department filter is optional; reports still load. */
      }
    }
    await this.load();
  }

  setYear(value: number): void {
    this.year.set(Number(value));
    void this.load();
  }

  setDepartment(value: string): void {
    this.department.set(value);
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const params = {
        year: this.year(),
        scope: this.scope(),
        department: this.department(),
      };
      const [report, balances] = await Promise.all([
        this.api.get<ReportData>('/reports', params),
        this.api.get<{ year: number; items: BalanceReportItem[] }>('/reports/balances', params),
      ]);
      this.report.set(report);
      this.balances.set(balances.items);
    } catch (err) {
      this.error.set(err instanceof ApiError ? err.message : 'Reports could not be loaded.');
      this.toast.error(this.error());
    } finally {
      this.loading.set(false);
    }
  }

  exportCsv(kind: 'requests' | 'balances' | 'departments'): void {
    const stamp = `${this.year()}-${todayStamp()}`;
    if (kind === 'balances') {
      downloadCsv(
        `leave-balances-${stamp}`,
        ['Employee No.', 'Employee', 'Department', 'Leave Type', 'Entitled', 'Used', 'Pending', 'Available'],
        this.balances().map((b) => [b.employeeNo, b.name, b.department, b.leaveType, b.entitled, b.used, b.pending, b.available]),
      );
      return;
    }
    if (kind === 'departments') {
      downloadCsv(
        `department-summary-${stamp}`,
        ['Department', 'Employees', 'Requests', 'Approved Days', 'Pending Requests'],
        (this.report()?.byDepartment ?? []).map((d) => [d.name, d.employees, d.requests, d.approvedDays, d.pending]),
      );
      return;
    }
    downloadCsv(
      `leave-report-${stamp}`,
      ['Employee No.', 'Employee', 'Department', 'Approved', 'Rejected', 'Pending', 'Approved Days'],
      (this.report()?.byEmployee ?? []).map((e) => [e.employeeNo, e.name, e.department, e.approved, e.rejected, e.pending, e.days]),
    );
  }

  barWidth(type: ReportTypeRow): number {
    const max = Math.max(1, ...(this.report()?.byType ?? []).map((row) => row.approvedDays));
    return Math.max(2, Math.round((type.approvedDays / max) * 100));
  }

  monthName(month: number): string {
    return monthName(month, true);
  }

  percent(value: number): string {
    return formatPercent(value);
  }
}
