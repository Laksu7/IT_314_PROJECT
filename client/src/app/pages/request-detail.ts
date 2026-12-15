import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import { SupabaseService } from '../core/supabase.service';
import { Balance, LeaveRequest, RequestDetail as RequestDetailModel } from '../core/models';
import { fmtDate, fmtRange } from '../core/format';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';
import { ReviewDialogComponent } from '../shared/review-dialog';

@Component({
  selector: 'app-request-detail',
  standalone: true,
  imports: [RouterLink, ...UI, ReviewDialogComponent],
  template: `
    @if (loading()) {
      <app-loading label="Loading leave request…" />
    } @else if (error()) {
      <div class="card card-pad">
        <app-empty icon="alertCircle" title="Request not available" [message]="error()">
          <a class="btn btn-primary btn-sm" routerLink="/dashboard">Back to dashboard</a>
        </app-empty>
      </div>
    } @else if (detail(); as d) {
      @if (d.request; as req) {
        <app-page-head title="Leave request" [sub]="'Request #' + req.id + ' · Filed ' + (req.submitted_at | fdate)">
          <a class="btn btn-ghost" [routerLink]="backLink()"><app-icon name="arrowLeft" [size]="17" /> Back</a>
          <a class="btn btn-outline" [routerLink]="['/requests', req.id, 'form']">
            <app-icon name="printer" [size]="17" /> Print form
          </a>
          @if (d.canReview) {
            <button type="button" class="btn btn-primary" (click)="reviewOpen.set(true)">
              <app-icon name="checkCircle" [size]="17" /> Review request
            </button>
          }
          @if (d.canCancel) {
            <button type="button" class="btn btn-outline danger-text" (click)="cancelTarget.set(req)">Cancel request</button>
          }
        </app-page-head>

        <div class="detail-layout">
          <div class="detail-main">
            <section [class]="'card status-panel status-panel-' + req.status">
              <span class="status-panel-icon">
                <app-icon
                  [name]="req.status === 'approved' ? 'checkCircle' : req.status === 'pending' ? 'clock' : req.status === 'rejected' ? 'xCircle' : 'info'"
                  [size]="26"
                />
              </span>
              <div class="status-panel-copy">
                <span class="eyebrow">{{ statusEyebrow(req) }}</span>
                <h2>{{ statusTitle(req) }}</h2>
                <p>{{ statusMessage(req, d) }}</p>
                @if (req.status === 'rejected' && req.review_comment) {
                  <div class="decision-note"><strong>Rejection reason</strong><p>{{ req.review_comment }}</p></div>
                }
                @if (req.status === 'approved' && req.review_comment) {
                  <div class="decision-note"><strong>Reviewer note</strong><p>{{ req.review_comment }}</p></div>
                }
              </div>
              <app-status [status]="req.status" />
            </section>

            <section class="card">
              <div class="employee-strip">
                <app-avatar [name]="req.user_name || ''" [size]="48" />
                <div class="employee-strip-main">
                  <strong>{{ req.user_name }}</strong>
                  <span>{{ req.position || 'Employee' }}{{ req.department ? ' · ' + req.department : '' }}</span>
                  <span class="employee-no">{{ req.employee_no }}</span>
                </div>
                <div class="employee-strip-meta">
                  <span>Submitted</span>
                  <strong>{{ req.submitted_at | fstamp }}</strong>
                </div>
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <div><h2 class="card-title">Request details</h2><p class="card-sub">The information submitted with this request.</p></div>
              </div>
              <div class="detail-grid">
                <div class="detail-item">
                  <span>Leave type</span>
                  <strong><i class="type-dot" [style.background]="req.type_color"></i>{{ req.type_name }}</strong>
                </div>
                <div class="detail-item">
                  <span>Dates</span>
                  <strong>{{ req.start_date | frange: req.end_date }}</strong>
                </div>
                <div class="detail-item">
                  <span>Working days</span>
                  <strong>{{ req.working_days | days }}</strong>
                </div>
                <div class="detail-item">
                  <span>Date filed</span>
                  <strong>{{ req.submitted_at | fdate }}</strong>
                </div>
                <div class="detail-item">
                  <span>Reviewed by</span>
                  <strong>{{ req.reviewer_name || 'Not reviewed yet' }}</strong>
                </div>
                <div class="detail-item">
                  <span>Decision date</span>
                  <strong>{{ req.reviewed_at ? (req.reviewed_at | fdate) : '—' }}</strong>
                </div>
                <div class="detail-item detail-item-wide">
                  <span>Reason for leave</span>
                  <p class="reason-text">{{ req.reason }}</p>
                </div>
                @if (req.attachment) {
                  <div class="detail-item detail-item-wide">
                    <span>Supporting document</span>
                    <button type="button" class="attachment-link" (click)="openAttachment(req)">
                      <app-icon name="paperclip" [size]="17" />
                      {{ req.attachment_name || 'View attachment' }}
                    </button>
                  </div>
                }
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <div><h2 class="card-title">Approval history</h2><p class="card-sub">A complete record of activity on this request.</p></div>
              </div>
              <div class="timeline">
                @for (item of d.history; track item.id) {
                  <div class="timeline-item">
                    <span [class]="'timeline-dot timeline-' + item.action"></span>
                    <div class="timeline-copy">
                      <div class="timeline-head">
                        <strong>{{ historyLabel(item.action) }}</strong>
                        <span>{{ item.created_at | fstamp }}</span>
                      </div>
                      <span class="timeline-actor">
                        {{ item.actor_name || 'System' }}{{ item.actor_role ? ' · ' + (item.actor_role === 'admin' ? 'Administrator' : item.actor_role === 'employee' ? 'Employee' : 'System') : '' }}
                      </span>
                      @if (item.comment) { <p class="timeline-comment">{{ item.comment }}</p> }
                    </div>
                  </div>
                }
              </div>
            </section>
          </div>

          <aside class="detail-side">
            @if (balance(); as bal) {
              <section class="card">
                <div class="card-head">
                  <div><h2 class="card-title">Leave credits</h2><p class="card-sub">{{ bal.name }} · {{ year() }}</p></div>
                </div>
                <div class="credit-inline credit-inline-stack">
                  <div><span>Entitled</span><strong>{{ bal.entitled }}</strong></div>
                  <div><span>Used</span><strong>{{ bal.used }}</strong></div>
                  <div><span>Pending</span><strong>{{ bal.pending }}</strong></div>
                  <div class="credit-available"><span>Available</span><strong>{{ bal.available }}</strong></div>
                </div>
                <div class="progress">
                  <span class="progress-used" [style.width.%]="part(bal, 'used')"></span>
                  <span class="progress-pending" [style.width.%]="part(bal, 'pending')"></span>
                </div>
                <div class="credit-meta">
                  <span><i class="dot dot-used"></i>{{ bal.used }} used</span>
                  <span><i class="dot dot-pending"></i>{{ bal.pending }} pending</span>
                </div>
              </section>
            }

            @if (d.canReview && req.status === 'pending') {
              <section class="card action-card">
                <span class="action-icon"><app-icon name="checkCircle" [size]="22" /></span>
                <h3>Ready for your decision</h3>
                <p>Review the credits and team coverage before approving or declining this request.</p>
                <button type="button" class="btn btn-primary btn-block" (click)="reviewOpen.set(true)">Review request</button>
              </section>
            }

            @if (d.teamConflicts.length) {
              <section class="card">
                <div class="card-head">
                  <div><h2 class="card-title">Team coverage</h2><p class="card-sub">Other approved leave on these dates.</p></div>
                </div>
                <div class="conflict-list">
                  @for (conflict of d.teamConflicts; track conflict.id) {
                    <div class="conflict-row">
                      <span><strong>{{ conflict.user_name }}</strong><br />{{ conflict.type_name }}</span>
                      <span>{{ conflict.start_date | frange: conflict.end_date }}</span>
                    </div>
                  }
                </div>
              </section>
            }

            <section class="card">
              <div class="card-head"><div><h2 class="card-title">Record details</h2></div></div>
              <div class="record-list">
                <div><span>Request number</span><strong>#{{ req.id }}</strong></div>
                <div><span>Current status</span><app-status [status]="req.status" /></div>
                <div><span>Last updated</span><strong>{{ (req.reviewed_at || req.cancelled_at || req.submitted_at) | fstamp }}</strong></div>
              </div>
            </section>
          </aside>
        </div>

        <app-review-dialog
          [open]="reviewOpen()"
          [request]="req"
          (decided)="onDecided()"
          (closed)="reviewOpen.set(false)"
        />

        <app-confirm
          [open]="!!cancelTarget()"
          title="Cancel leave request"
          message="Cancel this request? Any reserved days will be returned to your available credits."
          confirmLabel="Cancel request"
          tone="danger"
          [busy]="cancelBusy()"
          (confirmed)="cancelRequest()"
          (closed)="cancelTarget.set(null)"
        />
      }
    }
  `,
})
export class RequestDetail {
  private api = inject(Api);
  private toast = inject(Toast);
  private session = inject(Session);
  private supabase = inject(SupabaseService);

  id = input.required<string>();

  detail = signal<RequestDetailModel | null>(null);
  loading = signal(true);
  error = signal('');
  reviewOpen = signal(false);
  cancelTarget = signal<LeaveRequest | null>(null);
  cancelBusy = signal(false);

  year = computed(() => {
    const req = this.detail()?.request;
    return req ? Number(req.start_date.slice(0, 4)) : new Date().getFullYear();
  });

  balance = computed<Balance | null>(() => {
    const d = this.detail();
    if (!d) return null;
    return d.balances.find((b) => b.id === d.request.leave_type_id) ?? null;
  });

  backLink = computed(() => {
    const d = this.detail();
    const user = this.session.user();
    if (d && user && d.request.user_id === user.id) return ['/requests'];
    return user && user.role === 'admin' ? ['/approvals'] : ['/dashboard'];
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
      this.detail.set(await this.api.get<RequestDetailModel>(`/requests/${id}`));
    } catch (err) {
      this.error.set(err instanceof ApiError ? err.message : 'This leave request could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  async onDecided(): Promise<void> {
    this.reviewOpen.set(false);
    await this.load(this.id());
    await this.session.refresh();
  }

  async cancelRequest(): Promise<void> {
    const req = this.cancelTarget();
    if (!req || this.cancelBusy()) return;
    this.cancelBusy.set(true);
    try {
      await this.api.post(`/me/requests/${req.id}/cancel`);
      this.toast.success('Leave request cancelled.');
      this.cancelTarget.set(null);
      await this.load(req.id);
      await this.session.refresh();
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The request could not be cancelled.');
    } finally {
      this.cancelBusy.set(false);
    }
  }

  async openAttachment(req: LeaveRequest): Promise<void> {
    if (!req.attachment) return;
    const { data, error } = await this.supabase.client.storage
      .from('leave-documents')
      .createSignedUrl(req.attachment, 60);
    if (error || !data) {
      this.toast.error(error?.message || 'The attachment could not be opened.');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener');
  }

  part(balance: Balance, kind: 'used' | 'pending'): number {
    if (!balance.entitled) return 0;
    const value = kind === 'used' ? balance.used : balance.pending;
    return Math.min(100, Math.max(0, (value / balance.entitled) * 100));
  }

  statusEyebrow(req: LeaveRequest): string {
    if (req.status === 'pending') return 'Pending review';
    if (req.status === 'approved') return 'Approved leave';
    if (req.status === 'rejected') return 'Request declined';
    return 'Request cancelled';
  }

  statusTitle(req: LeaveRequest): string {
    if (req.status === 'pending') return 'Waiting for a decision';
    if (req.status === 'approved') return 'This leave has been approved';
    if (req.status === 'rejected') return 'This request was not approved';
    return 'This request was cancelled';
  }

  statusMessage(req: LeaveRequest, _detail: RequestDetailModel): string {
    const range = fmtRange(req.start_date, req.end_date);
    if (req.status === 'pending') {
      return `${range} · ${req.working_days} working day${req.working_days === 1 ? '' : 's'} submitted on ${fmtDate(req.submitted_at)}.`;
    }
    if (req.status === 'approved') {
      return `${range} · approved by ${req.reviewer_name || 'your reviewer'}${req.reviewed_at ? ` on ${fmtDate(req.reviewed_at)}` : ''}.`;
    }
    if (req.status === 'rejected') {
      return `${range} · reviewed by ${req.reviewer_name || 'your reviewer'}${req.reviewed_at ? ` on ${fmtDate(req.reviewed_at)}` : ''}.`;
    }
    return `${range} · cancelled${req.cancelled_at ? ` on ${fmtDate(req.cancelled_at)}` : ''}.`;
  }

  historyLabel(action: string): string {
    if (action === 'submitted') return 'Request submitted';
    if (action === 'approved') return 'Request approved';
    if (action === 'rejected') return 'Request rejected';
    if (action === 'cancelled') return 'Request cancelled';
    return action;
  }
}
