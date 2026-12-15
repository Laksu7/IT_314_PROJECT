import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { PayrollRun } from '../core/models';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

@Component({
  selector: 'app-payroll',
  standalone: true,
  imports: [FormsModule, RouterLink, ...UI],
  template: `
    <app-page-head title="Payroll" sub="Generate monthly payroll with unpaid-leave deductions built in.">
      <button type="button" class="btn btn-primary" (click)="openGenerate()"><app-icon name="plus" [size]="17" /> Generate payroll</button>
    </app-page-head>

    <div class="info-strip">
      <app-icon name="info" [size]="17" />
      <span>{{ method() }}</span>
    </div>

    <div class="card">
      @if (loading()) {
        <app-loading label="Loading payroll runs…" />
      } @else if (!items().length) {
        <app-empty icon="wallet" title="No payroll runs yet" message="Generate a payroll run for a month to create payslips for active employees.">
          <button type="button" class="btn btn-primary btn-sm" (click)="openGenerate()">Generate payroll</button>
        </app-empty>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Period</th><th>Pay date</th><th>Employees</th><th>Gross pay</th><th>Leave deductions</th><th>Net pay</th><th>Status</th><th class="th-actions">Actions</th></tr>
            </thead>
            <tbody>
              @for (run of items(); track run.id) {
                <tr>
                  <td data-label="Period"><a class="table-primary" [routerLink]="['/payroll', run.id]">{{ run.label }}</a><span class="table-sub">Run #{{ run.id }}</span></td>
                  <td data-label="Pay date">{{ run.pay_date | fdate }}</td>
                  <td data-label="Employees">{{ run.employees }}</td>
                  <td data-label="Gross pay">{{ run.gross | money }}</td>
                  <td data-label="Leave deductions">{{ run.leave_deductions | money }}</td>
                  <td data-label="Net pay"><strong>{{ run.net | money }}</strong></td>
                  <td data-label="Status"><app-status [status]="run.status" /></td>
                  <td data-label="Actions" class="td-actions">
                    <a class="btn btn-ghost btn-sm" [routerLink]="['/payroll', run.id]">View</a>
                    @if (run.status === 'draft') {
                      <button type="button" class="btn btn-ghost btn-sm danger-text" (click)="deleteTarget.set(run)">Delete</button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>

    <app-modal [open]="generateOpen()" title="Generate payroll" subtitle="Payslips are created for active employees with a monthly salary." size="sm" (closed)="closeGenerate()">
      @if (generateError()) {
        <div class="notice notice-danger"><app-icon name="alertCircle" [size]="18" /><p>{{ generateError() }}</p></div>
      }
      <label class="field">
        <span class="field-label">Payroll month</span>
        <input type="month" name="payrollMonth" [(ngModel)]="month" />
        <span class="field-hint">A month can only have one payroll run. You can recalculate while it is a draft.</span>
      </label>
      <div modalFooter class="modal-actions">
        <button type="button" class="btn btn-outline" (click)="closeGenerate()">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="generateBusy()" (click)="generate()">
          @if (generateBusy()) { <span class="btn-spinner"></span> }
          Generate payroll
        </button>
      </div>
    </app-modal>

    <app-confirm
      [open]="!!deleteTarget()"
      title="Delete draft payroll"
      [message]="'Delete the draft payroll for ' + (deleteTarget()?.label || 'this month') + '? All payslips in this run will be removed.'"
      confirmLabel="Delete draft"
      tone="danger"
      [busy]="deleteBusy()"
      (confirmed)="remove()"
      (closed)="deleteTarget.set(null)"
    />
  `,
})
export class Payroll implements OnInit {
  private api = inject(Api);
  private router = inject(Router);
  private toast = inject(Toast);

  items = signal<PayrollRun[]>([]);
  method = signal('Daily rate = monthly salary × 12 ÷ 261. Unpaid leave days are deducted from basic pay.');
  loading = signal(true);
  generateOpen = signal(false);
  generateBusy = signal(false);
  generateError = signal('');
  month = '';
  deleteTarget = signal<PayrollRun | null>(null);
  deleteBusy = signal(false);

  async ngOnInit(): Promise<void> {
    const now = new Date();
    this.month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const data = await this.api.get<{ items: PayrollRun[]; method: { description: string } }>('/payroll/runs');
      this.items.set(data.items);
      if (data.method?.description) this.method.set(data.method.description);
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Payroll runs could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  openGenerate(): void {
    this.generateError.set('');
    this.generateOpen.set(true);
  }

  closeGenerate(): void {
    if (!this.generateBusy()) this.generateOpen.set(false);
  }

  async generate(): Promise<void> {
    if (this.generateBusy()) return;
    if (!/^\d{4}-\d{2}$/.test(this.month)) {
      this.generateError.set('Choose a payroll month.');
      return;
    }
    this.generateBusy.set(true);
    this.generateError.set('');
    try {
      const result = await this.api.post<{ id: number; employees: number }>('/payroll/runs', { month: this.month });
      this.toast.success(`Payroll generated for ${result.employees} employees.`);
      this.generateOpen.set(false);
      await this.router.navigate(['/payroll', result.id]);
    } catch (err) {
      this.generateError.set(err instanceof ApiError ? err.message : 'Payroll could not be generated.');
    } finally {
      this.generateBusy.set(false);
    }
  }

  async remove(): Promise<void> {
    const run = this.deleteTarget();
    if (!run || this.deleteBusy()) return;
    this.deleteBusy.set(true);
    try {
      await this.api.delete(`/payroll/runs/${run.id}`);
      this.toast.success('Draft payroll deleted.');
      this.deleteTarget.set(null);
      await this.load();
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The payroll run could not be deleted.');
    } finally {
      this.deleteBusy.set(false);
    }
  }
}
