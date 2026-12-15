import { Component, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import { RequestDetail } from '../core/models';
import { UI } from '../shared/ui';

@Component({
  selector: 'app-leave-form',
  standalone: true,
  imports: [RouterLink, ...UI],
  template: `
    @if (loading()) {
      <app-loading label="Preparing the printable form…" />
    } @else if (error()) {
      <div class="card card-pad">
        <app-empty icon="alertCircle" title="Form not available" [message]="error()">
          <a class="btn btn-primary btn-sm" [routerLink]="['/requests', id()]">Back to request</a>
        </app-empty>
      </div>
    } @else if (detail(); as d) {
      <div class="print-toolbar no-print">
        <a class="btn btn-ghost" [routerLink]="['/requests', d.request.id]">
          <app-icon name="arrowLeft" [size]="17" /> Back to request
        </a>
        <button type="button" class="btn btn-primary" (click)="print()">
          <app-icon name="printer" [size]="17" /> Print / save as PDF
        </button>
      </div>

      <article class="leave-form-sheet">
        <header class="form-letterhead">
          <div class="form-company">
            <span class="form-company-rule"></span>
            <div>
              <strong>{{ d.company }}</strong>
              <span>Human Resources · Leave Administration</span>
            </div>
          </div>
          <div class="form-doc-meta">
            <span>Form No. LR-{{ d.request.id.toString().padStart(4, '0') }}</span>
            <span>Filed {{ d.request.submitted_at | fdate }}</span>
          </div>
        </header>

        <div class="form-title-block">
          <h1>Employee Leave Application</h1>
          <p>Official record of leave filed through the Employee Leave Management System.</p>
          <app-status [status]="d.request.status" />
        </div>

        <section class="form-block">
          <h2>1. Employee information</h2>
          <div class="form-table two-col">
            <div><span>Employee name</span><strong>{{ d.request.user_name }}</strong></div>
            <div><span>Employee number</span><strong>{{ d.request.employee_no }}</strong></div>
            <div><span>Department</span><strong>{{ d.request.department || '—' }}</strong></div>
            <div><span>Position</span><strong>{{ d.request.position || '—' }}</strong></div>
          </div>
        </section>

        <section class="form-block">
          <h2>2. Leave details</h2>
          <div class="form-table two-col">
            <div><span>Leave type</span><strong>{{ d.request.type_name }}</strong></div>
            <div><span>Working days</span><strong>{{ d.request.working_days }}</strong></div>
            <div><span>Start date</span><strong>{{ d.request.start_date | fdate }}</strong></div>
            <div><span>End date</span><strong>{{ d.request.end_date | fdate }}</strong></div>
          </div>
          <div class="form-field">
            <span>Reason for leave</span>
            <p>{{ d.request.reason }}</p>
          </div>
          @if (d.request.attachment) {
            <div class="form-field">
              <span>Supporting document</span>
              <p>{{ d.request.attachment_name || 'Attached to the electronic record' }}</p>
            </div>
          }
        </section>

        <section class="form-block">
          <h2>3. Decision</h2>
          <div class="form-table two-col">
            <div><span>Decision</span><strong class="capitalize">{{ d.request.status === 'pending' ? 'For review' : d.request.status }}</strong></div>
            <div><span>Reviewed by</span><strong>{{ d.request.reviewer_name || '—' }}</strong></div>
            <div><span>Decision date</span><strong>{{ d.request.reviewed_at ? (d.request.reviewed_at | fdate) : '—' }}</strong></div>
            <div><span>Review note</span><strong>{{ d.request.review_comment || '—' }}</strong></div>
          </div>
        </section>

        <section class="form-block">
          <h2>4. Signatures</h2>
          <div class="signature-grid">
            <div class="signature-box">
              <span class="signature-line"></span>
              <strong>{{ d.request.user_name }}</strong>
              <span>Employee signature · Date</span>
            </div>
            <div class="signature-box">
              <span class="signature-line"></span>
              <strong>{{ d.request.reviewer_name || 'Manager / Administrator' }}</strong>
              <span>Approver signature · Date</span>
            </div>
          </div>
        </section>

        <footer class="form-footer">
          <span>{{ d.company }} · Employee Leave Management System</span>
          <span>Generated from request #{{ d.request.id }} · {{ today | fdate }}</span>
        </footer>
      </article>
    }
  `,
})
export class LeaveForm {
  private api = inject(Api);
  private session = inject(Session);

  id = input.required<string>();
  detail = signal<RequestDetail | null>(null);
  loading = signal(true);
  error = signal('');
  readonly today = new Date().toISOString().slice(0, 10);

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
      const detail = await this.api.get<RequestDetail>(`/requests/${id}`);
      this.detail.set(detail);
      if (detail.company) this.session.setCompany(detail.company);
    } catch (err) {
      this.error.set(err instanceof ApiError ? err.message : 'The printable form could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  print(): void {
    window.print();
  }
}
