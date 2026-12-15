import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import { Balance, LeaveCheck, LeaveRules, LeaveType } from '../core/models';
import { fmtRange } from '../core/format';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';
import { DateRangePickerComponent } from '../shared/date-range-picker';

interface SubmitResult {
  id: number;
  type: string;
  days: number;
  start: string;
  end: string;
  reviewer: string;
}

@Component({
  selector: 'app-apply',
  standalone: true,
  imports: [FormsModule, RouterLink, ...UI, DateRangePickerComponent],
  template: `
    @if (loading()) {
      <app-loading label="Loading leave options…" />
    } @else if (success(); as result) {
      <div class="success-card card card-pad">
        <span class="success-icon"><app-icon name="checkCircle" [size]="34" /></span>
        <span class="eyebrow">Request submitted</span>
        <h1>Your leave request is with {{ result.reviewer }}</h1>
        <p>
          {{ result.type }} · {{ result.start | frange: result.end }} ·
          {{ result.days }} {{ result.days === 1 ? 'working day' : 'working days' }}
        </p>
        <div class="success-note">
          <app-icon name="info" [size]="18" />
          <span>You will receive a notification once your request has been reviewed.</span>
        </div>
        <div class="success-actions">
          <a class="btn btn-primary" [routerLink]="['/requests', result.id]">View request</a>
          <a class="btn btn-outline" [routerLink]="['/requests', result.id, 'form']">
            <app-icon name="printer" [size]="17" /> Print form
          </a>
          <button type="button" class="btn btn-ghost" (click)="applyAnother()">Apply for another leave</button>
        </div>
      </div>
    } @else {
      <app-page-head
        title="Apply for leave"
        sub="Choose your leave type and dates. Weekends and company holidays are excluded automatically."
      >
        <a class="btn btn-outline" routerLink="/calendar"><app-icon name="calendar" [size]="17" /> View calendar</a>
      </app-page-head>

      @if (rules(); as r) {
        @if (!r.types.length) {
          <div class="card card-pad">
            <app-empty icon="briefcase" title="No leave types available" message="Your administrator has not made any leave types available for your account yet." />
          </div>
        } @else {
          <div class="apply-layout">
            <section class="card card-pad">
              @if (error()) {
                <div class="notice notice-danger" role="alert">
                  <app-icon name="alertCircle" [size]="18" />
                  <p>{{ error() }}</p>
                </div>
              }

              <div class="form-section">
                <div class="form-section-head">
                  <span class="step-number">1</span>
                  <div><h2>Leave details</h2><p>Tell us what kind of leave you need and why.</p></div>
                </div>

                <label class="field">
                  <span class="field-label">Leave type</span>
                  <select [ngModel]="selectedTypeId()" (ngModelChange)="setType($event)" name="type">
                    <option [ngValue]="''">Select a leave type</option>
                    @for (type of r.types; track type.id) {
                      <option [ngValue]="type.id">{{ type.name }}</option>
                    }
                  </select>
                </label>

                @if (selectedType(); as type) {
                  <div class="type-hint">
                    <span class="type-hint-item">
                      <i class="type-dot" [style.background]="type.color"></i>{{ type.name }}
                    </span>
                    <span>{{ type.default_days }} days/year default</span>
                    <span>{{ availableFor(type.id) }} available</span>
                    @if (type.requires_document) { <span>Supporting document required</span> }
                    @if (type.advance_exempt) { <span>Can be filed on short notice</span> }
                    @if (!type.paid) { <span>Unpaid leave</span> }
                  </div>
                }

                <div class="field">
                  <span class="field-label">Leave dates</span>
                  <app-date-range-picker
                    [start]="startDate()"
                    [end]="endDate()"
                    [min]="minDate()"
                    [holidays]="r.holidays"
                    [booked]="r.booked"
                    (startChange)="onStartChange($event)"
                    (endChange)="onEndChange($event)"
                  />
                </div>

                @if (startDate()) {
                  <div class="selected-range">
                    <app-icon name="calendar" [size]="17" />
                    <span>
                      {{ startDate() | frange: endDate() }}
                      @if (check(); as c) {
                        <strong>· {{ c.days }} {{ c.days === 1 ? 'working day' : 'working days' }}</strong>
                      }
                    </span>
                  </div>
                }

                <label class="field">
                  <span class="field-label">Reason for leave</span>
                  <textarea
                    rows="4"
                    maxlength="500"
                    name="reason"
                    [ngModel]="reason()"
                    (ngModelChange)="setReason($event)"
                    placeholder="Briefly explain the reason for your leave."
                  ></textarea>
                  <span class="field-hint">{{ reason().length }}/500 characters</span>
                </label>

                <div class="field">
                  <span class="field-label">
                    Supporting document
                    @if (selectedType()?.requires_document) { <em class="required">Required</em> }
                    @else { <em>Optional</em> }
                  </span>
                  <div class="file-field">
                    <input
                      #fileInput
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                      (change)="onFile($event)"
                      hidden
                    />
                    @if (file()) {
                      <span class="file-chip">
                        <app-icon name="paperclip" [size]="16" />
                        <span>{{ file()!.name }}</span>
                        <button type="button" class="file-remove" (click)="removeFile(fileInput)" aria-label="Remove file">
                          <app-icon name="x" [size]="14" />
                        </button>
                      </span>
                    } @else {
                      <button type="button" class="btn btn-outline btn-sm" (click)="fileInput.click()">
                        <app-icon name="upload" [size]="16" /> Choose file
                      </button>
                      <span class="field-hint">PDF, JPG, PNG, DOC or DOCX · up to 5 MB</span>
                    }
                  </div>
                </div>
              </div>

              <div class="form-section-head review-step">
                <span class="step-number">2</span>
                <div><h2>Review and submit</h2><p>Your request is checked against your available credits and existing leave.</p></div>
              </div>

              @if (checking()) {
                <div class="checking-line"><span class="spinner spinner-sm"></span> Checking dates and credits…</div>
              } @else if (checkError()) {
                <div class="notice notice-warning">
                  <app-icon name="alert" [size]="18" />
                  <p>{{ checkError() }}</p>
                </div>
              } @else if (check(); as c) {
                <div class="check-summary">
                  <div class="check-metric"><span>Working days</span><strong>{{ c.days }}</strong></div>
                  <div class="check-metric"><span>Entitled</span><strong>{{ c.entitled }}</strong></div>
                  <div class="check-metric"><span>Used</span><strong>{{ c.used }}</strong></div>
                  <div class="check-metric"><span>Pending</span><strong>{{ c.pending }}</strong></div>
                  <div class="check-metric check-highlight">
                    <span>Available</span><strong>{{ c.available }}</strong>
                  </div>
                </div>

                @if (c.overBalance) {
                  <div class="notice notice-danger">
                    <app-icon name="alertCircle" [size]="18" />
                    <p>
                      This request exceeds your available {{ selectedType()?.name }} credits by
                      {{ c.days - c.available }} day(s). Adjust the dates or speak with your administrator.
                    </p>
                  </div>
                }
                @if (c.overlap.length) {
                  <div class="notice notice-danger">
                    <app-icon name="alertCircle" [size]="18" />
                    <div>
                      <p>These dates overlap an existing leave request:</p>
                      @for (overlap of c.overlap; track overlap.id) {
                        <span class="notice-line">{{ overlap.type_name }} · {{ overlap.start_date | frange: overlap.end_date }} · {{ overlap.status }}</span>
                      }
                    </div>
                  </div>
                }
                @if (c.documentRequired && !file()) {
                  <div class="notice notice-warning">
                    <app-icon name="paperclip" [size]="18" />
                    <p>This leave type requires a supporting document before it can be submitted.</p>
                  </div>
                }
              } @else if (startDate() && !endDate()) {
                <div class="notice notice-info">
                  <app-icon name="info" [size]="18" />
                  <p>Select the last day of your leave to see the working-day count.</p>
                </div>
              }

              <div class="form-actions">
                <a class="btn btn-ghost" routerLink="/requests">Cancel</a>
                <button type="button" class="btn btn-primary" [disabled]="!canSubmit() || submitting()" (click)="submit()">
                  @if (submitting()) { <span class="btn-spinner"></span> }
                  {{ submitting() ? 'Submitting…' : 'Submit request' }}
                </button>
              </div>
            </section>

            <aside class="apply-side">
              <section class="card">
                <div class="card-head">
                  <div><h2 class="card-title">Your leave credits</h2><p class="card-sub">As of today, {{ r.today | fdate }}</p></div>
                </div>
                <div class="side-credits">
                  @for (balance of balances(); track balance.id) {
                    <div class="side-credit" [class.side-credit-active]="balance.id === selectedTypeId()">
                      <div class="side-credit-top">
                        <span><i class="type-dot" [style.background]="balance.color"></i>{{ balance.name }}</span>
                        <strong>{{ balance.available }}</strong>
                      </div>
                      <div class="progress progress-sm">
                        <span class="progress-used" [style.width.%]="part(balance, 'used')"></span>
                        <span class="progress-pending" [style.width.%]="part(balance, 'pending')"></span>
                      </div>
                      <div class="side-credit-meta">
                        <span>{{ balance.entitled }} entitled</span>
                        <span>{{ balance.used }} used · {{ balance.pending }} pending</span>
                      </div>
                    </div>
                  }
                </div>
              </section>

              <section class="card policy-card">
                <div class="card-head"><div><h2 class="card-title">Before you submit</h2></div></div>
                <ul class="policy-list">
                  <li><app-icon name="info" [size]="16" /><span>Weekends and company holidays are not counted as leave days.</span></li>
                  <li><app-icon name="clock" [size]="16" /><span>
                    @if (selectedType()?.advance_exempt) {
                      This leave type can be filed on short notice.
                    } @else {
                      Planned leave must be filed at least {{ r.minAdvanceDays }} days ahead.
                    }
                  </span></li>
                  <li><app-icon name="alert" [size]="16" /><span>Requests cannot overlap your existing pending or approved leave.</span></li>
                  <li><app-icon name="shield" [size]="16" /><span>Submitting reserves the days from your available credits while the request is pending.</span></li>
                </ul>
              </section>
            </aside>
          </div>
        }
      }
    }
  `,
})
export class Apply implements OnInit, OnDestroy {
  private api = inject(Api);
  private toast = inject(Toast);
  private session = inject(Session);

  loading = signal(true);
  rules = signal<LeaveRules | null>(null);
  balances = signal<Balance[]>([]);
  selectedTypeId = signal('');
  startDate = signal('');
  endDate = signal('');
  reason = signal('');
  file = signal<File | null>(null);
  check = signal<LeaveCheck | null>(null);
  checking = signal(false);
  checkError = signal('');
  error = signal('');
  submitting = signal(false);
  success = signal<SubmitResult | null>(null);

  private checkToken = 0;
  private refreshTimer: number | null = null;

  selectedType = computed<LeaveType | null>(() =>
    this.rules()?.types.find((type) => type.id === this.selectedTypeId()) ?? null,
  );

  minDate = computed(() => {
    const rules = this.rules();
    if (!rules) return '';
    return this.selectedType()?.advance_exempt ? rules.today : rules.minDate;
  });

  canSubmit = computed(() => {
    const check = this.check();
    return (
      !!check &&
      !check.overBalance &&
      !check.overlap.length &&
      this.reason().trim().length > 0 &&
      !(check.documentRequired && !this.file()) &&
      !this.checking() &&
      !this.submitting()
    );
  });

  async ngOnInit(): Promise<void> {
    await this.load();
    /* Keep credits and booked dates fresh while the form is open. */
    this.refreshTimer = window.setInterval(() => void this.refreshCredits(), 60_000);
  }

  ngOnDestroy(): void {
    if (this.refreshTimer) window.clearInterval(this.refreshTimer);
  }

  availableFor(typeId: string): number {
    return this.balances().find((balance) => balance.id === typeId)?.available ?? 0;
  }

  private async refreshCredits(): Promise<void> {
    if (this.loading() || this.submitting() || this.success()) return;
    try {
      const [rules, balances] = await Promise.all([
        this.api.get<LeaveRules>('/leave/rules'),
        this.api.get<{ year: number; items: Balance[] }>('/me/balances'),
      ]);
      this.rules.set(rules);
      this.balances.set(balances.items);
      if (this.selectedTypeId() && this.startDate() && this.endDate()) void this.runCheck();
    } catch {
      /* Keep the current values if the refresh fails. */
    }
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [rules, balances] = await Promise.all([
        this.api.get<LeaveRules>('/leave/rules'),
        this.api.get<{ year: number; items: Balance[] }>('/me/balances'),
      ]);
      this.rules.set(rules);
      this.balances.set(balances.items);
    } catch (err) {
      this.error.set(err instanceof ApiError ? err.message : 'Leave options could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  setType(value: number | string): void {
    this.selectedTypeId.set(String(value) || '');
    this.check.set(null);
    this.checkError.set('');
    const min = this.minDate();
    if (min && this.startDate() && this.startDate() < min) {
      this.startDate.set('');
      this.endDate.set('');
    }
    if (this.selectedType() && this.startDate() && this.endDate()) void this.runCheck();
  }

  onStartChange(value: string): void {
    this.startDate.set(value);
    if (!value) this.endDate.set('');
    if (!this.endDate()) this.check.set(null);
    this.scheduleCheck();
  }

  onEndChange(value: string): void {
    this.endDate.set(value);
    this.scheduleCheck();
  }

  setReason(value: string): void {
    this.reason.set(value);
    this.error.set('');
  }

  private scheduleCheck(): void {
    if (!this.selectedTypeId() || !this.startDate() || !this.endDate()) {
      this.check.set(null);
      this.checkError.set('');
      return;
    }
    void this.runCheck();
  }

  private async runCheck(): Promise<void> {
    const token = ++this.checkToken;
    this.checking.set(true);
    this.checkError.set('');
    try {
      const result = await this.api.post<LeaveCheck>('/leave/check', {
        type_id: this.selectedTypeId(),
        start_date: this.startDate(),
        end_date: this.endDate(),
      });
      if (token === this.checkToken) this.check.set(result);
    } catch (err) {
      if (token === this.checkToken) {
        this.check.set(null);
        this.checkError.set(err instanceof ApiError ? err.message : 'These dates could not be checked.');
      }
    } finally {
      if (token === this.checkToken) this.checking.set(false);
    }
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const chosen = input.files?.[0] ?? null;
    if (!chosen) return;
    const allowed = /\.(pdf|jpe?g|png|docx?)$/i.test(chosen.name);
    if (!allowed) {
      this.error.set('Unsupported file type. Please attach a PDF, JPG, PNG, DOC or DOCX file.');
      input.value = '';
      return;
    }
    if (chosen.size > 5 * 1024 * 1024) {
      this.error.set('The file is too large. The maximum size is 5 MB.');
      input.value = '';
      return;
    }
    this.file.set(chosen);
    this.error.set('');
  }

  removeFile(input: HTMLInputElement): void {
    this.file.set(null);
    input.value = '';
  }

  async submit(): Promise<void> {
    if (!this.canSubmit() || this.submitting()) return;
    if (!this.reason().trim()) {
      this.error.set('Enter a reason for your leave.');
      return;
    }
    this.submitting.set(true);
    this.error.set('');
    try {
      const form = new FormData();
      form.append('type_id', String(this.selectedTypeId()));
      form.append('start_date', this.startDate());
      form.append('end_date', this.endDate());
      form.append('reason', this.reason().trim());
      if (this.file()) form.append('attachment', this.file()!);
      const result = await this.api.post<SubmitResult>('/leave/requests', form);
      this.success.set(result);
      await this.session.refresh();
    } catch (err) {
      this.error.set(err instanceof ApiError ? err.message : 'Your leave request could not be submitted.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      this.submitting.set(false);
    }
  }

  async applyAnother(): Promise<void> {
    this.success.set(null);
    this.selectedTypeId.set('');
    this.startDate.set('');
    this.endDate.set('');
    this.reason.set('');
    this.file.set(null);
    this.check.set(null);
    this.checkError.set('');
    this.error.set('');
    await this.load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  part(balance: Balance, kind: 'used' | 'pending'): number {
    if (!balance.entitled) return 0;
    const value = kind === 'used' ? balance.used : balance.pending;
    return Math.min(100, Math.max(0, (value / balance.entitled) * 100));
  }
}
