import { Component, OnInit, inject, signal } from '@angular/core';
import { Api, ApiError } from '../core/api.service';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

interface SecurityData {
  sessions: number;
  failedLogins: number;
  auditEntries: number;
  activeUsers: number;
  totalUsers: number;
  hashedPasswords: number;
  passwordPolicy: string;
  sessionPolicy: string;
  backupPolicy: string;
  controls: {
    confidentiality: string[];
    integrity: string[];
    availability: string[];
  };
}

@Component({
  selector: 'app-security',
  standalone: true,
  imports: [...UI],
  template: `
    <app-page-head
      title="Security"
      sub="How the system protects the confidentiality, integrity and availability of leave records."
    />

    @if (loading()) {
      <app-loading label="Loading security overview…" />
    } @else if (data(); as d) {
      <div class="security-grid">
        <section class="card security-card">
          <div class="security-head">
            <span class="security-badge security-badge-c"><app-icon name="shield" [size]="20" /></span>
            <div><h2>Confidentiality</h2><p>Only the right people can see the right data.</p></div>
          </div>
          <ul class="security-list">
            @for (item of d.controls.confidentiality; track item) { <li><app-icon name="check" [size]="15" /><span>{{ item }}</span></li> }
          </ul>
          <div class="security-metric">
            <strong>{{ d.hashedPasswords }}/{{ d.totalUsers }}</strong>
            <span>accounts store hashed passwords</span>
          </div>
        </section>

        <section class="card security-card">
          <div class="security-head">
            <span class="security-badge security-badge-i"><app-icon name="file" [size]="20" /></span>
            <div><h2>Integrity</h2><p>Records stay accurate and cannot be silently changed.</p></div>
          </div>
          <ul class="security-list">
            @for (item of d.controls.integrity; track item) { <li><app-icon name="check" [size]="15" /><span>{{ item }}</span></li> }
          </ul>
          <div class="security-metric">
            <strong>{{ d.auditEntries }}</strong>
            <span>audit entries recorded</span>
          </div>
        </section>

        <section class="card security-card">
          <div class="security-head">
            <span class="security-badge security-badge-a"><app-icon name="clock" [size]="20" /></span>
            <div><h2>Availability</h2><p>The system stays usable and recoverable.</p></div>
          </div>
          <ul class="security-list">
            @for (item of d.controls.availability; track item) { <li><app-icon name="check" [size]="15" /><span>{{ item }}</span></li> }
          </ul>
          <div class="security-metric">
            <strong>{{ d.activeUsers }}</strong>
            <span>active users · {{ d.totalUsers }} accounts</span>
          </div>
        </section>
      </div>

      <div class="security-columns">
        <section class="card">
          <div class="card-head"><div><h2 class="card-title">Policies in force</h2></div></div>
          <div class="security-policy">
            <div><span>Passwords</span><p>{{ d.passwordPolicy }}</p></div>
            <div><span>Sessions</span><p>{{ d.sessionPolicy }}</p></div>
            <div><span>Backup</span><p>{{ d.backupPolicy }}</p></div>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><div><h2 class="card-title">Last 24 hours</h2></div></div>
          <div class="security-stats">
            <div><strong>{{ d.failedLogins }}</strong><span>Failed sign-ins</span></div>
            <div><strong>{{ d.auditEntries }}</strong><span>Audit entries</span></div>
            <div><strong>{{ d.activeUsers }}</strong><span>Active accounts</span></div>
          </div>
          <p class="security-note">
            Supabase Auth rate-limits repeated sign-in attempts. Every account change,
            leave decision and administrator action is written to the audit log under
            <strong>Audit log</strong>.
          </p>
        </section>
      </div>
    } @else {
      <div class="card card-pad">
        <app-empty icon="shield" title="Security overview unavailable" [message]="error()" />
      </div>
    }
  `,
})
export class Security implements OnInit {
  private api = inject(Api);
  private toast = inject(Toast);

  data = signal<SecurityData | null>(null);
  loading = signal(true);
  error = signal('');

  async ngOnInit(): Promise<void> {
    try {
      this.data.set(await this.api.get<SecurityData>('/admin/security'));
    } catch (err) {
      this.error.set(err instanceof ApiError ? err.message : 'The security overview could not be loaded.');
      this.toast.error(this.error());
    } finally {
      this.loading.set(false);
    }
  }
}
