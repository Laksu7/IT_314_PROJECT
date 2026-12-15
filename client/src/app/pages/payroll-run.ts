import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { PayrollRun as PayrollRunModel, PayrollRunDetail, Payslip } from '../core/models';
import { downloadCsv } from '../core/download';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

type RunAction = 'regenerate' | 'finalize' | 'pay' | 'delete';

@Component({
  selector: 'app-payroll-run',
  standalone: true,
  imports: [FormsModule, RouterLink, ...UI],
  template: `
    @if (loading()) {
      <app-loading label="Loading payroll run…" />
    } @else if (error()) {
      <div class="card card-pad">
        <app-empty icon="alertCircle" title="Payroll run unavailable" [message]="error()">
          <a class="btn btn-primary btn-sm" routerLink="/payroll">Back to payroll</a>
        </app-empty>
      </div>
    } @else if (detail(); as d) {
      <app-page-head [title]="d.run.label" [sub]="'Payroll register · ' + d.run.period_start + ' to ' + d.run.period_end">
        <a class="btn btn-ghost" routerLink="/payroll"><app-icon name="arrowLeft" [size]="17" /> Payroll</a>
        <button type="button" class="btn btn-outline" (click)="exportCsv()"><app-icon name="download" [size]="17" /> Export CSV</button>
        @if (d.run.status === 'draft') {
          <button type="button" class="btn btn-outline" (click)="ask('regenerate')"><app-icon name="refresh" [size]="17" /> Recalculate</button>
          <button type="button" class="btn btn-primary" (click)="ask('finalize')"><app-icon name="checkCircle" [size]="17" /> Finalize payroll</button>
        }
        @if (d.run.status === 'finalized') {
          <button type="button" class="btn btn-primary" (click)="ask('pay')"><app-icon name="wallet" [size]="17" /> Mark as paid</button>
        }
      </app-page-head>

      <section [class]="'card payroll-status-card payroll-status-' + d.run.status">
        <div>
          <span class="eyebrow">Payroll status</span>
          <div class="payroll-status-title">
            <app-status [status]="d.run.status" />
            <strong>{{ statusHeadline(d.run) }}</strong>
          </div>
          <p>{{ statusCopy(d.run) }}</p>
        </div>
        <div class="payroll-status-meta">
          <span>Pay date</span>
          <strong>{{ d.run.pay_date | fdate }}</strong>
          @if (d.run.status === 'paid' && d.run.paid_at) {
            <span>Paid on</span>
            <strong>{{ d.run.paid_at | fdate }}</strong>
          }
          @if (d.run.status === 'draft' && d.run.created_at) {
            <span>Created</span>
            <strong>{{ d.run.created_at | fdate }}</strong>
          }
        </div>
      </section>

      <div class="stat-grid">
        <article class="stat-card">
          <span class="stat-icon"><app-icon name="users" [size]="19" /></span>
          <div><strong>{{ d.run.employees }}</strong><span>Employees</span></div>
        </article>
        <article class="stat-card">
          <span class="stat-icon"><app-icon name="wallet" [size]="19" /></span>
          <div><strong>{{ d.run.gross | money }}</strong><span>Gross pay</span></div>
        </article>
        <article class="stat-card">
          <span class="stat-icon"><app-icon name="calendar" [size]="19" /></span>
          <div><strong>{{ d.run.leave_deductions | money }}</strong><span>Leave deductions</span></div>
          <span class="stat-note">Unpaid leave</span>
        </article>
        <article class="stat-card">
          <span class="stat-icon"><app-icon name="checkCircle" [size]="19" /></span>
          <div><strong>{{ d.run.net | money }}</strong><span>Net pay</span></div>
          <span class="stat-note">{{ d.run.deductions | money }} total deductions</span>
        </article>
      </div>

      <section class="card">
        <div class="card-head">
          <div><h2 class="card-title">Payslips</h2><p class="card-sub">Unpaid leave is calculated from approved requests in this period.</p></div>
          @if (d.run.status === 'draft') { <span class="section-note">Adjust allowances and deductions before finalizing.</span> }
        </div>
        @if (!d.items.length) {
          <app-empty icon="wallet" title="No payslips in this run" message="Recalculate the payroll to create payslips." />
        } @else {
          <div class="table-wrap">
            <table class="data-table payroll-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Monthly salary</th>
                  <th>Unpaid days</th>
                  <th>Leave deduction</th>
                  <th>Allowances</th>
                  <th>Other deductions</th>
                  <th>Net pay</th>
                  <th class="th-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (payslip of d.items; track payslip.id) {
                  <tr>
                    <td data-label="Employee">
                      <a class="table-primary" [routerLink]="['/payslips', payslip.id]">{{ payslip.name }}</a>
                      <span class="table-sub">{{ payslip.employee_no }}{{ payslip.department ? ' · ' + payslip.department : '' }}</span>
                    </td>
                    <td data-label="Monthly salary">{{ payslip.monthly_salary | money: true }}</td>
                    <td data-label="Unpaid days">{{ payslip.unpaid_leave_days }}</td>
                    <td data-label="Leave deduction">{{ payslip.leave_deduction | money: true }}</td>
                    <td data-label="Allowances">{{ payslip.allowances | money: true }}</td>
                    <td data-label="Other deductions">{{ payslip.other_deductions | money: true }}</td>
                    <td data-label="Net pay"><strong>{{ payslip.net_pay | money: true }}</strong></td>
                    <td data-label="Actions" class="td-actions">
                      <a class="btn btn-ghost btn-sm" [routerLink]="['/payslips', payslip.id]">View</a>
                      @if (d.run.status === 'draft') {
                        <button type="button" class="btn btn-ghost btn-sm" (click)="openAdjust(payslip)">Adjust</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        <p class="method-note"><app-icon name="info" [size]="15" /> {{ d.method.description }}</p>
      </section>

      @if (d.run.status === 'draft') {
        <div class="danger-zone">
          <div><strong>Delete draft payroll</strong><span>Remove this run and all of its payslips.</span></div>
          <button type="button" class="btn btn-danger-soft" (click)="ask('delete')">Delete draft</button>
        </div>
      }

      <app-modal [open]="adjustOpen()" title="Adjust payslip" [subtitle]="adjustTarget()?.name || ''" size="md" (closed)="closeAdjust()">
        @if (adjustError()) {
          <div class="notice notice-danger"><app-icon name="alertCircle" [size]="18" /><p>{{ adjustError() }}</p></div>
        }
        @if (adjustTarget(); as payslip) {
          <div class="adjust-summary">
            <div><span>Basic pay</span><strong>{{ payslip.basic_pay | money: true }}</strong></div>
            <div><span>Unpaid leave deduction</span><strong>{{ payslip.leave_deduction | money: true }}</strong></div>
            <div><span>Current net pay</span><strong>{{ payslip.net_pay | money: true }}</strong></div>
          </div>
          <div class="form-grid">
            <label class="field">
              <span class="field-label">Allowances</span>
              <input type="number" name="allowances" [(ngModel)]="adjustForm.allowances" min="0" step="0.01" />
            </label>
            <label class="field">
              <span class="field-label">Other deductions</span>
              <input type="number" name="otherDeductions" [(ngModel)]="adjustForm.other_deductions" min="0" step="0.01" />
            </label>
            <label class="field field-wide">
              <span class="field-label">Remarks (optional)</span>
              <textarea name="remarks" rows="2" maxlength="200" [(ngModel)]="adjustForm.remarks"></textarea>
            </label>
          </div>
        }
        <div modalFooter class="modal-actions">
          <button type="button" class="btn btn-outline" (click)="closeAdjust()">Cancel</button>
          <button type="button" class="btn btn-primary" [disabled]="adjustBusy()" (click)="saveAdjust()">
            @if (adjustBusy()) { <span class="btn-spinner"></span> }
            Save payslip
          </button>
        </div>
      </app-modal>

      <app-confirm
        [open]="!!pendingAction()"
        [title]="confirmTitle()"
        [message]="confirmMessage()"
        [confirmLabel]="confirmLabel()"
        [tone]="pendingAction() === 'delete' ? 'danger' : 'primary'"
        [busy]="actionBusy()"
        (confirmed)="runAction()"
        (closed)="pendingAction.set(null)"
      />
    }
  `,
})
export class PayrollRun {
  private api = inject(Api);
  private router = inject(Router);
  private toast = inject(Toast);

  id = input.required<string>();
  detail = signal<PayrollRunDetail | null>(null);

  exportCsv(): void {
    const d = this.detail();
    if (!d) return;
    downloadCsv(
      `payroll-${d.run.period_start}`,
      ['Employee No.', 'Employee', 'Department', 'Position', 'Monthly Salary', 'Working Days', 'Paid Leave', 'Unpaid Leave', 'Daily Rate', 'Basic Pay', 'Allowances', 'Gross Pay', 'Leave Deduction', 'Other Deductions', 'Total Deductions', 'Net Pay', 'Remarks'],
      d.items.map((p) => [
        p.employee_no || '', p.name || '', p.department || '', p.position || '',
        p.monthly_salary, p.working_days, p.paid_leave_days, p.unpaid_leave_days, p.daily_rate,
        p.basic_pay, p.allowances, p.gross_pay, p.leave_deduction, p.other_deductions,
        p.total_deductions, p.net_pay, p.remarks || '',
      ]),
    );
  }
  loading = signal(true);
  error = signal('');
  pendingAction = signal<RunAction | null>(null);
  actionBusy = signal(false);

  adjustOpen = signal(false);
  adjustBusy = signal(false);
  adjustError = signal('');
  adjustTarget = signal<Payslip | null>(null);
  adjustForm = { allowances: 0, other_deductions: 0, remarks: '' };

  confirmTitle = computed(() => {
    const action = this.pendingAction();
    if (action === 'regenerate') return 'Recalculate payroll';
    if (action === 'finalize') return 'Finalize payroll';
    if (action === 'pay') return 'Mark payroll as paid';
    return 'Delete draft payroll';
  });

  confirmMessage = computed(() => {
    const action = this.pendingAction();
    const run = this.detail()?.run;
    if (!run) return '';
    if (action === 'regenerate') {
      return `Recalculate all payslips for ${run.label}? Existing draft adjustments and remarks will be preserved where possible.`;
    }
    if (action === 'finalize') {
      return `Finalize ${run.label}? Payslips will become visible to employees and the run can no longer be edited.`;
    }
    if (action === 'pay') {
      return `Mark ${run.label} as paid? Employees will be notified that their salary has been released.`;
    }
    return `Delete the draft payroll for ${run.label}? All payslips in this run will be permanently removed.`;
  });

  confirmLabel = computed(() => {
    const action = this.pendingAction();
    if (action === 'regenerate') return 'Recalculate';
    if (action === 'finalize') return 'Finalize payroll';
    if (action === 'pay') return 'Mark as paid';
    return 'Delete draft';
  });

  constructor() {
    effect(() => {
      const id = this.id();
      if (id) void this.load(id);
    });
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.detail.set(await this.api.get<PayrollRunDetail>(`/payroll/runs/${id}`));
    } catch (err) {
      this.error.set(err instanceof ApiError ? err.message : 'This payroll run could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  statusHeadline(run: PayrollRunModel): string {
    if (run.status === 'draft') return 'Draft payroll — review before finalizing';
    if (run.status === 'finalized') return 'Finalized — ready to release';
    return 'Paid and released';
  }

  statusCopy(run: PayrollRunModel): string {
    if (run.status === 'draft') {
      return 'You can recalculate the run, adjust individual payslips and delete the draft. Payslips are not visible to employees yet.';
    }
    if (run.status === 'finalized') {
      return 'Employees can now view their payslips. Mark the run as paid once salaries have been released.';
    }
    return 'The payroll for this period has been marked as paid. Records are locked and available for reporting.';
  }

  ask(action: RunAction): void {
    this.pendingAction.set(action);
  }

  async runAction(): Promise<void> {
    const action = this.pendingAction();
    const run = this.detail()?.run;
    if (!action || !run || this.actionBusy()) return;
    this.actionBusy.set(true);
    try {
      if (action === 'regenerate') {
        await this.api.post(`/payroll/runs/${run.id}/regenerate`);
        this.toast.success('Payroll recalculated.');
      } else if (action === 'finalize') {
        await this.api.post(`/payroll/runs/${run.id}/finalize`);
        this.toast.success('Payroll finalized. Payslips are now available.');
      } else if (action === 'pay') {
        await this.api.post(`/payroll/runs/${run.id}/pay`);
        this.toast.success('Payroll marked as paid.');
      } else if (action === 'delete') {
        await this.api.delete(`/payroll/runs/${run.id}`);
        this.toast.success('Draft payroll deleted.');
        this.pendingAction.set(null);
        await this.router.navigate(['/payroll']);
        return;
      }
      this.pendingAction.set(null);
      await this.load(run.id);
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The payroll action could not be completed.');
    } finally {
      this.actionBusy.set(false);
    }
  }

  openAdjust(payslip: Payslip): void {
    this.adjustTarget.set(payslip);
    this.adjustForm = {
      allowances: Number(payslip.allowances) || 0,
      other_deductions: Number(payslip.other_deductions) || 0,
      remarks: payslip.remarks || '',
    };
    this.adjustError.set('');
    this.adjustOpen.set(true);
  }

  closeAdjust(): void {
    if (!this.adjustBusy()) this.adjustOpen.set(false);
  }

  async saveAdjust(): Promise<void> {
    const payslip = this.adjustTarget();
    if (!payslip || this.adjustBusy()) return;
    this.adjustBusy.set(true);
    this.adjustError.set('');
    try {
      await this.api.put(`/payroll/payslips/${payslip.id}`, {
        allowances: Number(this.adjustForm.allowances) || 0,
        other_deductions: Number(this.adjustForm.other_deductions) || 0,
        remarks: this.adjustForm.remarks,
      });
      this.toast.success('Payslip updated.');
      this.adjustOpen.set(false);
      const run = this.detail()?.run;
      if (run) await this.load(run.id);
    } catch (err) {
      this.adjustError.set(err instanceof ApiError ? err.message : 'The payslip could not be updated.');
    } finally {
      this.adjustBusy.set(false);
    }
  }
}
