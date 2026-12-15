import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError } from '../core/api.service';
import { Balance, LeaveRequest, RequestDetail } from '../core/models';
import { daysLabel, fmtRange } from '../core/format';
import { Toast } from '../core/toast.service';
import { UI } from './ui';

@Component({
  selector: 'app-review-dialog',
  standalone: true,
  imports: [FormsModule, ...UI],
  template: `
    <app-modal
      [open]="open()"
      title="Review leave request"
      [subtitle]="request() ? request()!.type_name + ' · ' + rangeLabel() : ''"
      size="md"
      (closed)="close()"
    >
      @if (request(); as req) {
        <div class="review-summary">
          <div class="review-person">
            <app-avatar [name]="req.user_name || ''" [size]="42" />
            <div>
              <strong>{{ req.user_name }}</strong>
              <span>{{ req.employee_no }}{{ req.department ? ' · ' + req.department : '' }}</span>
            </div>
          </div>
          <div class="review-dates">
            <div><span>Dates</span><strong>{{ req.start_date | frange: req.end_date }}</strong></div>
            <div><span>Working days</span><strong>{{ req.working_days | days }}</strong></div>
            <div><span>Date filed</span><strong>{{ req.submitted_at | fdate }}</strong></div>
          </div>
        </div>

        <div class="review-reason">
          <span class="label-text">Reason for leave</span>
          <p>{{ req.reason }}</p>
        </div>

        @if (loading()) {
          <app-loading label="Checking the employee's credits…" />
        } @else if (balance(); as bal) {
          <div class="review-credits">
            <div class="review-credit-head">
              <span class="label-text">Leave credits</span>
              <span class="muted">{{ bal.name }}</span>
            </div>
            <div class="credit-inline">
              <div><span>Entitled</span><strong>{{ bal.entitled }}</strong></div>
              <div><span>Used</span><strong>{{ bal.used }}</strong></div>
              <div><span>Pending</span><strong>{{ bal.pending }}</strong></div>
              <div><span>Available</span><strong>{{ bal.available }}</strong></div>
            </div>
            @if (detail()?.teamConflicts?.length) {
              <div class="notice notice-warning">
                <app-icon name="alert" [size]="18" />
                <div>
                  <strong>{{ detail()!.teamConflicts.length }} team member(s) already on leave</strong>
                  <p>
                    @for (c of detail()!.teamConflicts; track c.id) {
                      <span>{{ c.user_name }} · {{ c.start_date | frange: c.end_date }} · {{ c.type_name }}</span>
                    }
                  </p>
                </div>
              </div>
            }
          </div>
        }

        @if (error()) {
          <div class="notice notice-danger">
            <app-icon name="alertCircle" [size]="18" />
            <p>{{ error() }}</p>
          </div>
        }

        <label class="field">
          <span class="field-label">Review note <em>{{ actionHint() }}</em></span>
          <textarea
            rows="3"
            maxlength="500"
            [(ngModel)]="comment"
            placeholder="Add context for the employee. A note is required when rejecting."
          ></textarea>
        </label>
      } @else {
        <app-loading />
      }

      <div modalFooter class="modal-actions">
        <button type="button" class="btn btn-outline" (click)="close()">Cancel</button>
        <button type="button" class="btn btn-danger-soft" [disabled]="busy()" (click)="submit('reject')">
          Reject
        </button>
        <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="submit('approve')">
          @if (busy()) { <span class="btn-spinner"></span> }
          Approve request
        </button>
      </div>
    </app-modal>
  `,
})
export class ReviewDialogComponent {
  private api = inject(Api);
  private toast = inject(Toast);

  open = input(false);
  request = input<LeaveRequest | null>(null);
  decided = output<'approved' | 'rejected'>();
  closed = output<void>();

  comment = '';
  detail = signal<RequestDetail | null>(null);
  loading = signal(false);
  busy = signal(false);
  error = signal('');

  rangeLabel = computed(() => {
    const req = this.request();
    return req ? fmtRange(req.start_date, req.end_date) : '';
  });

  balance = computed<Balance | null>(() => {
    const req = this.request();
    const detail = this.detail();
    if (!req || !detail) return null;
    return detail.balances.find((b) => b.id === req.leave_type_id) ?? null;
  });

  actionHint = computed(() => (this.busy() ? 'Submitting…' : 'Required for rejection'));

  constructor() {
    effect(() => {
      const open = this.open();
      const req = this.request();
      if (open && req) {
        this.comment = '';
        this.error.set('');
        void this.load(req);
      }
    });
  }

  private async load(req: LeaveRequest): Promise<void> {
    this.loading.set(true);
    this.detail.set(null);
    try {
      this.detail.set(await this.api.get<RequestDetail>(`/requests/${req.id}`));
    } catch {
      /* The review can still proceed; the server performs the authoritative checks. */
    } finally {
      this.loading.set(false);
    }
  }

  async submit(action: 'approve' | 'reject'): Promise<void> {
    const req = this.request();
    if (!req || this.busy()) return;
    if (action === 'reject' && !this.comment.trim()) {
      this.error.set('Please provide a reason when rejecting this request.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.post(`/requests/${req.id}/review`, {
        action,
        comment: this.comment.trim(),
      });
      this.toast.success(action === 'approve' ? 'Leave request approved.' : 'Leave request rejected.');
      this.decided.emit(action === 'approve' ? 'approved' : 'rejected');
      this.closed.emit();
    } catch (err) {
      this.error.set(err instanceof ApiError ? err.message : 'The request could not be reviewed.');
    } finally {
      this.busy.set(false);
    }
  }

  close(): void {
    if (!this.busy()) this.closed.emit();
  }
}
