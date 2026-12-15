import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import { PayslipDetail } from '../core/models';
import { UI } from '../shared/ui';

@Component({
  selector: 'app-payslip-detail',
  standalone: true,
  imports: [RouterLink, ...UI],
  template: `
    @if (loading()) {
      <app-loading label="Loading payslip…" />
    } @else if (error()) {
      <div class="card card-pad">
        <app-empty icon="alertCircle" title="Payslip unavailable" [message]="error()">
          <a class="btn btn-primary btn-sm" routerLink="/payslips">Back to payslips</a>
        </app-empty>
      </div>
    } @else if (detail(); as d) {
      <div class="print-toolbar no-print">
        <a class="btn btn-ghost" [routerLink]="backLink()"><app-icon name="arrowLeft" [size]="17" /> Back</a>
        <button type="button" class="btn btn-primary" (click)="print()"><app-icon name="printer" [size]="17" /> Print / save as PDF</button>
      </div>

      <article class="payslip-sheet">
        <header class="form-letterhead">
          <div class="form-company">
            <span class="form-company-rule"></span>
            <div>
              <strong>{{ d.company }}</strong>
              <span>Payroll · Confidential</span>
            </div>
          </div>
          <div class="form-doc-meta">
            <span>Payslip No. PS-{{ d.payslip.id.toString().padStart(4, '0') }}</span>
            <span>{{ d.run.label }}</span>
          </div>
        </header>

        <div class="form-title-block payslip-title">
          <div>
            <h1>Payslip</h1>
            <p>{{ d.run.period_start | fdate }} – {{ d.run.period_end | fdate }}</p>
          </div>
          <app-status [status]="d.run.status" />
        </div>

        <section class="form-block">
          <h2>Employee</h2>
          <div class="form-table two-col">
            <div><span>Employee name</span><strong>{{ d.employee.name }}</strong></div>
            <div><span>Employee number</span><strong>{{ d.employee.employee_no }}</strong></div>
            <div><span>Department</span><strong>{{ d.employee.department || '—' }}</strong></div>
            <div><span>Position</span><strong>{{ d.employee.position || '—' }}</strong></div>
            <div><span>Pay date</span><strong>{{ d.run.pay_date | fdate }}</strong></div>
            <div><span>Working days in period</span><strong>{{ d.payslip.working_days }}</strong></div>
          </div>
        </section>

        <div class="payslip-columns">
          <section class="form-block payslip-panel">
            <h2>Earnings</h2>
            <div class="payslip-line"><span>Monthly basic pay</span><strong>{{ d.payslip.basic_pay | money: true }}</strong></div>
            <div class="payslip-line"><span>Allowances</span><strong>{{ d.payslip.allowances | money: true }}</strong></div>
            <div class="payslip-line payslip-line-total"><span>Gross pay</span><strong>{{ d.payslip.gross_pay | money: true }}</strong></div>
          </section>

          <section class="form-block payslip-panel">
            <h2>Deductions</h2>
            <div class="payslip-line">
              <span>Unpaid leave · {{ d.payslip.unpaid_leave_days }} day(s) × {{ d.payslip.daily_rate | money: true }}</span>
              <strong>{{ d.payslip.leave_deduction | money: true }}</strong>
            </div>
            <div class="payslip-line"><span>Other deductions</span><strong>{{ d.payslip.other_deductions | money: true }}</strong></div>
            <div class="payslip-line payslip-line-total"><span>Total deductions</span><strong>{{ d.payslip.total_deductions | money: true }}</strong></div>
          </section>
        </div>

        <section class="net-pay-block">
          <span>Net pay</span>
          <strong>{{ d.payslip.net_pay | money: true }}</strong>
        </section>

        <section class="form-block">
          <h2>Leave summary</h2>
          <div class="form-table three-col">
            <div><span>Paid leave days</span><strong>{{ d.payslip.paid_leave_days }}</strong></div>
            <div><span>Unpaid leave days</span><strong>{{ d.payslip.unpaid_leave_days }}</strong></div>
            <div><span>Daily rate</span><strong>{{ d.payslip.daily_rate | money: true }}</strong></div>
          </div>
          @if (d.payslip.remarks) {
            <div class="form-field"><span>Remarks</span><p>{{ d.payslip.remarks }}</p></div>
          }
        </section>

        <p class="payslip-note">This payslip is generated from approved leave records and the employee's current monthly salary. It is a confidential payroll document.</p>

        <footer class="form-footer">
          <span>{{ d.company }} · Employee Leave Management System</span>
          <span>Generated {{ today | fdate }}</span>
        </footer>
      </article>
    }
  `,
})
export class PayslipDetailPage {
  private api = inject(Api);
  private session = inject(Session);

  id = input.required<string>();
  detail = signal<PayslipDetail | null>(null);
  loading = signal(true);
  error = signal('');
  readonly today = new Date().toISOString().slice(0, 10);

  backLink = computed(() => {
    if (this.session.isAdmin() && this.detail()?.run?.id) {
      return ['/payroll', String(this.detail()!.run.id)];
    }
    return ['/payslips'];
  });

  constructor() {
    effect(() => {
      const id = this.id();
      if (id) void this.load(Number(id));
    });
  }

  private async load(id: number): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.detail.set(await this.api.get<PayslipDetail>(`/payslips/${id}`));
    } catch (err) {
      this.error.set(err instanceof ApiError ? err.message : 'This payslip could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  print(): void {
    window.print();
  }
}
