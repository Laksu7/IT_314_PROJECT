import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import {
  AdminDashboard,
  Balance,
  EmployeeDashboard,
} from '../core/models';
import { actionLabel, greeting, roleLabel } from '../core/format';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, ...UI],
  template: `
    @if (loading()) {
      <app-loading label="Preparing your dashboard…" />
    } @else {
      <div class="page-head dashboard-head">
        <div class="page-head-copy">
          <span class="eyebrow">{{ dateLabel }}</span>
          <h1 class="page-title">{{ greeting() }}, {{ firstName() }}</h1>
          <p class="page-sub">{{ role() }} workspace · {{ session.company() }}</p>
        </div>
        <div class="page-actions">
          @if (session.canApply()) {
            <a class="btn btn-primary" routerLink="/apply">
              <app-icon name="plus" [size]="17" /> Apply for leave
            </a>
            <a class="btn btn-outline" routerLink="/calendar">
              <app-icon name="calendar" [size]="17" /> Calendar
            </a>
          }
          @if (session.user()?.role === 'admin') {
            <a class="btn btn-outline" routerLink="/approvals">
              <app-icon name="checkCircle" [size]="17" /> Review requests
            </a>
          }
        </div>
      </div>

      @if (employeeData(); as d) {
        @if (d.counts.pending > 0) {
          <div class="notice notice-info">
            <app-icon name="clock" [size]="19" />
            <p>
              You have <strong>{{ d.counts.pending }}</strong> leave
              {{ d.counts.pending === 1 ? 'request' : 'requests' }} awaiting review.
              <a routerLink="/requests">View your requests</a>
            </p>
          </div>
        }

        <section class="section-block">
          <div class="section-head">
            <div>
              <h2>Leave credits</h2>
              <p>Your available balance for {{ d.year }}, including pending requests.</p>
            </div>
            <span class="section-note">{{ availableTotal() }} days available in total</span>
          </div>
          <div class="credit-grid">
            @for (balance of d.balances; track balance.id) {
              <article class="credit-card">
                <div class="credit-top">
                  <span class="type-name"><i class="type-dot" [style.background]="balance.color"></i>{{ balance.name }}</span>
                  @if (!balance.paid) { <span class="mini-tag">Unpaid</span> }
                </div>
                <div class="credit-value">
                  <strong>{{ balance.available }}</strong>
                  <span>of {{ balance.entitled }} days available</span>
                </div>
                <div class="progress" aria-hidden="true">
                  <span class="progress-used" [style.width.%]="part(balance, 'used')"></span>
                  <span class="progress-pending" [style.width.%]="part(balance, 'pending')"></span>
                </div>
                <div class="credit-meta">
                  <span><i class="dot dot-used"></i>{{ balance.used }} used</span>
                  <span><i class="dot dot-pending"></i>{{ balance.pending }} pending</span>
                </div>
              </article>
            }
          </div>
        </section>

        <div class="dash-columns">
          <section class="card">
            <div class="card-head">
              <div>
                <h2 class="card-title">Recent requests</h2>
                <p class="card-sub">Your latest leave applications and their status.</p>
              </div>
              <a class="card-link" routerLink="/requests">View all <app-icon name="arrowRight" [size]="15" /></a>
            </div>
            @if (!d.recent.length) {
              <app-empty icon="file" title="No leave requests yet" message="When you apply for leave, it will appear here.">
                <a class="btn btn-primary btn-sm" routerLink="/apply">Apply for leave</a>
              </app-empty>
            } @else {
              <div class="request-list">
                @for (request of d.recent; track request.id) {
                  <a class="request-row" [routerLink]="['/requests', request.id]">
                    <span class="request-type">
                      <i class="type-dot" [style.background]="request.type_color"></i>
                      <span>
                        <strong>{{ request.type_name }}</strong>
                        <span>{{ request.start_date | frange: request.end_date }} · {{ request.working_days | days }}</span>
                      </span>
                    </span>
                    <span class="request-row-end">
                      <app-status [status]="request.status" />
                      <app-icon name="chevronRight" [size]="16" />
                    </span>
                  </a>
                }
              </div>
            }
          </section>

          <div class="dash-side">
            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Upcoming leave</h2>
                  <p class="card-sub">Approved time away.</p>
                </div>
              </div>
              @if (!d.upcoming.length) {
                <div class="quiet-empty">
                  <app-icon name="calendar" [size]="22" />
                  <p>No approved leave scheduled.</p>
                  <a class="link-btn" routerLink="/apply">Plan some time off</a>
                </div>
              } @else {
                <div class="upcoming-list">
                  @for (request of d.upcoming; track request.id) {
                    <a class="upcoming-row" [routerLink]="['/requests', request.id]">
                      <span class="date-tile">
                        <strong>{{ request.start_date | fdate: 'short' }}</strong>
                        <span>{{ request.working_days | days }}</span>
                      </span>
                      <span>
                        <strong>{{ request.type_name }}</strong>
                        <span>{{ request.start_date | frange: request.end_date }}</span>
                      </span>
                    </a>
                  }
                </div>
              }
            </section>

            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Announcements</h2>
                  <p class="card-sub">Updates from your administrator.</p>
                </div>
              </div>
              @if (!d.announcements.length) {
                <div class="quiet-empty"><p>No announcements right now.</p></div>
              } @else {
                <div class="announcement-list">
                  @for (item of d.announcements; track item.id) {
                    <article class="announcement">
                      <span class="announcement-date">{{ item.published_at | fdate }}</span>
                      <strong>{{ item.title }}</strong>
                      <p>{{ item.body }}</p>
                    </article>
                  }
                </div>
              }
            </section>
          </div>
        </div>
      }

      @if (adminData(); as d) {
        <div class="stat-grid">
          <article class="stat-card">
            <span class="stat-icon"><app-icon name="users" [size]="19" /></span>
            <div><strong>{{ d.stats.employees }}</strong><span>Total employees</span></div>
            <span class="stat-note">{{ d.stats.active }} active</span>
          </article>
          <article class="stat-card">
            <span class="stat-icon"><app-icon name="clock" [size]="19" /></span>
            <div><strong>{{ d.stats.pending }}</strong><span>Pending requests</span></div>
            <a class="stat-link" routerLink="/approvals">Review</a>
          </article>
          <article class="stat-card">
            <span class="stat-icon"><app-icon name="checkCircle" [size]="19" /></span>
            <div><strong>{{ d.stats.approvedMonth }}</strong><span>Approved this month</span></div>
            <span class="stat-note">{{ d.stats.rejectedMonth }} rejected</span>
          </article>
          <article class="stat-card">
            <span class="stat-icon"><app-icon name="calendar" [size]="19" /></span>
            <div><strong>{{ d.stats.onLeaveToday }}</strong><span>On leave today</span></div>
          </article>
        </div>

        <div class="dash-columns">
          <section class="card">
            <div class="card-head">
              <div>
                <h2 class="card-title">Leave utilization</h2>
                <p class="card-sub">Approved leave days against total entitlement for {{ d.year }}.</p>
              </div>
              <span class="utilization-value">{{ d.utilization }}%</span>
            </div>
            <div class="utilization-bar">
              <span [style.width.%]="d.utilization"></span>
            </div>
            <div class="utilization-meta">
              <span>{{ d.approvedDays }} approved days</span>
              <span>{{ d.totalEntitled }} entitled days</span>
            </div>
            <div class="dept-list">
              @for (dept of d.departments; track dept.id) {
                <div class="dept-row">
                  <span class="dept-name">{{ dept.name }}</span>
                  <span class="dept-people">{{ dept.employees }} {{ dept.employees === 1 ? 'person' : 'people' }}</span>
                  <span class="dept-days">{{ dept.approvedDays }} days</span>
                  <span class="dept-pending">{{ dept.pending }} pending</span>
                </div>
              }
            </div>
          </section>

          <section class="card">
            <div class="card-head">
              <div>
                <h2 class="card-title">Pending requests</h2>
                <p class="card-sub">Requests waiting for a decision.</p>
              </div>
              <a class="card-link" routerLink="/approvals">All</a>
            </div>
            @if (!d.pendingRequests.length) {
              <div class="quiet-empty"><app-icon name="checkCircle" [size]="22" /><p>No pending requests.</p></div>
            } @else {
              <div class="simple-list">
                @for (request of d.pendingRequests; track request.id) {
                  <div class="simple-row">
                    <app-avatar [name]="request.user_name || ''" [size]="32" />
                    <span class="simple-main">
                      <strong>{{ request.user_name }}</strong>
                      <span>{{ request.type_name }} · {{ request.start_date | frange: request.end_date }}</span>
                    </span>
                    <app-status status="pending" />
                  </div>
                }
              </div>
            }
          </section>
        </div>

        <div class="dash-columns">
          <section class="card">
            <div class="card-head">
              <div>
                <h2 class="card-title">Recent system activity</h2>
                <p class="card-sub">The latest changes across ELMS.</p>
              </div>
              <a class="card-link" routerLink="/admin/audit">Audit log</a>
            </div>
            <div class="activity-list">
              @for (log of d.audits; track log.id) {
                <div class="activity-row">
                  <span class="activity-dot activity-approved"></span>
                  <span class="activity-main">
                    <strong>{{ actionLabel(log.action) }}</strong>
                    <span>{{ log.user_name || 'System' }} · {{ log.details }}</span>
                  </span>
                  <span class="activity-time">{{ log.created_at | ago }}</span>
                </div>
              }
            </div>
          </section>

          <div class="dash-side">
            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">Management shortcuts</h2>
                  <p class="card-sub">Common administrative tasks.</p>
                </div>
              </div>
              <div class="shortcut-grid">
                <a class="shortcut" routerLink="/admin/employees"><app-icon name="users" [size]="18" /><span>Employees</span></a>
                <a class="shortcut" routerLink="/admin/leave-types"><app-icon name="briefcase" [size]="18" /><span>Leave types</span></a>
                <a class="shortcut" routerLink="/admin/holidays"><app-icon name="sun" [size]="18" /><span>Holidays</span></a>
                <a class="shortcut" routerLink="/admin/settings"><app-icon name="settings" [size]="18" /><span>Settings</span></a>
                <a class="shortcut" routerLink="/reports"><app-icon name="chart" [size]="18" /><span>Reports</span></a>
                <a class="shortcut" routerLink="/payroll"><app-icon name="wallet" [size]="18" /><span>Payroll</span></a>
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <div>
                  <h2 class="card-title">On leave today</h2>
                  <p class="card-sub">{{ d.stats.onLeaveToday }} {{ d.stats.onLeaveToday === 1 ? 'person' : 'people' }} away.</p>
                </div>
              </div>
              @if (!d.onLeaveToday.length) {
                <div class="quiet-empty"><p>No one is on leave today.</p></div>
              } @else {
                <div class="simple-list">
                  @for (request of d.onLeaveToday.slice(0, 4); track request.id) {
                    <a class="simple-row" [routerLink]="['/requests', request.id]">
                      <app-avatar [name]="request.user_name || ''" [size]="30" />
                      <span class="simple-main"><strong>{{ request.user_name }}</strong><span>{{ request.department }}</span></span>
                      <span class="muted">{{ request.type_name }}</span>
                    </a>
                  }
                </div>
              }
            </section>
          </div>
        </div>
      }
    }
  `,
})
export class Dashboard implements OnInit {
  readonly session = inject(Session);
  private api = inject(Api);
  private toast = inject(Toast);

  readonly today = new Date();
  readonly dateLabel = this.today.toLocaleDateString('en-PH', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  readonly greeting = greeting;

  loading = signal(true);
  employeeData = signal<EmployeeDashboard | null>(null);

  adminData = signal<AdminDashboard | null>(null);

  firstName = computed(() => {
    const name = this.session.user()?.name ?? '';
    return name.split(' ')[0] || 'there';
  });
  role = computed(() => roleLabel(this.session.role()));
  availableTotal = computed(() =>
    (this.employeeData()?.balances ?? []).reduce((sum, b) => sum + b.available, 0),
  );

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      if (this.session.role() === 'admin') {
        this.adminData.set(await this.api.get<AdminDashboard>('/admin/dashboard'));
      } else {
        this.employeeData.set(await this.api.get<EmployeeDashboard>('/me/dashboard'));
      }
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The dashboard could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  part(balance: Balance, kind: 'used' | 'pending'): number {
    if (!balance.entitled) return 0;
    const value = kind === 'used' ? balance.used : balance.pending;
    return Math.min(100, Math.max(0, (value / balance.entitled) * 100));
  }

  actionLabel(action: string): string {
    return actionLabel(action);
  }
}
