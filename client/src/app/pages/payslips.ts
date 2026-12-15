import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { MyPayslip } from '../core/models';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

@Component({
  selector: 'app-payslips',
  standalone: true,
  imports: [RouterLink, ...UI],
  template: `
    <app-page-head title="Payslips" sub="Your finalized payslips and unpaid-leave deductions." />

    <div class="info-strip">
      <app-icon name="info" [size]="17" />
      <span>Payslips become available after HR finalizes the monthly payroll. Unpaid leave beyond your entitlements is deducted from basic pay.</span>
    </div>

    <div class="card">
      @if (loading()) {
        <app-loading label="Loading payslips…" />
      } @else if (!items().length) {
        <app-empty icon="wallet" title="No payslips available" message="Your payslips will appear here once payroll has been finalized." />
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Period</th><th>Pay date</th><th>Unpaid leave</th><th>Gross pay</th><th>Deductions</th><th>Net pay</th><th>Status</th><th class="th-actions">Actions</th></tr></thead>
            <tbody>
              @for (slip of items(); track slip.id) {
                <tr>
                  <td data-label="Period"><a class="table-primary" [routerLink]="['/payslips', slip.id]">{{ slip.label }}</a><span class="table-sub">{{ slip.period_start | frange: slip.period_end }}</span></td>
                  <td data-label="Pay date">{{ slip.pay_date | fdate }}</td>
                  <td data-label="Unpaid leave">{{ slip.unpaid_leave_days | days }}</td>
                  <td data-label="Gross pay">{{ slip.gross_pay | money: true }}</td>
                  <td data-label="Deductions">{{ slip.total_deductions | money: true }}</td>
                  <td data-label="Net pay"><strong>{{ slip.net_pay | money: true }}</strong></td>
                  <td data-label="Status"><app-status [status]="slip.status" /></td>
                  <td data-label="Actions" class="td-actions"><a class="btn btn-ghost btn-sm" [routerLink]="['/payslips', slip.id]">View</a></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
})
export class Payslips implements OnInit {
  private api = inject(Api);
  private toast = inject(Toast);

  items = signal<MyPayslip[]>([]);
  loading = signal(true);

  async ngOnInit(): Promise<void> {
    try {
      const data = await this.api.get<{ items: MyPayslip[] }>('/me/payslips');
      this.items.set(data.items);
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Payslips could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }
}
