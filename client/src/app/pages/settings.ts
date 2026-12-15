import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import { downloadJson } from '../core/download';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

interface SettingsData {
  company_name: string;
  min_advance_days: number;
}

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [FormsModule, RouterLink, ...UI],
  template: `
    <app-page-head title="Settings" sub="Company preferences, leave rules and data management." />

    @if (loading()) {
      <app-loading label="Loading settings…" />
    } @else {
      <div class="settings-layout">
        <div class="settings-main">
          <section class="card">
            <div class="card-head">
              <div><h2 class="card-title">Company</h2><p class="card-sub">Shown throughout the application and on forms.</p></div>
            </div>
            @if (saveError()) {
              <div class="notice notice-danger"><app-icon name="alertCircle" [size]="18" /><p>{{ saveError() }}</p></div>
            }
            <div class="form-grid">
              <label class="field field-wide">
                <span class="field-label">Company name</span>
                <input type="text" name="companyName" [(ngModel)]="form.company_name" maxlength="120" />
              </label>
            </div>
          </section>

          <section class="card">
            <div class="card-head">
              <div><h2 class="card-title">Leave rules</h2><p class="card-sub">Applied to new leave requests and approvals.</p></div>
            </div>
            <div class="form-grid">
              <label class="field">
                <span class="field-label">Minimum advance filing (days)</span>
                <input type="number" name="advanceDays" [(ngModel)]="form.min_advance_days" min="0" max="60" />
                <span class="field-hint">Planned leave must start at least this many days after submission. Zero disables the rule.</span>
              </label>
            </div>
            <div class="form-actions form-actions-left">
              <button type="button" class="btn btn-primary" [disabled]="saving()" (click)="save()">
                @if (saving()) { <span class="btn-spinner"></span> }
                Save settings
              </button>
            </div>
          </section>

          <section class="card">
            <div class="card-head">
              <div><h2 class="card-title">Backup</h2><p class="card-sub">Download a complete JSON snapshot of the database.</p></div>
            </div>
            <p class="settings-copy">The backup includes employees, leave requests, balances, payroll, announcements, settings and the audit log. Store it somewhere secure.</p>
            <button type="button" class="btn btn-outline" [disabled]="backupBusy()" (click)="downloadBackup()">
              @if (backupBusy()) { <span class="btn-spinner"></span> } @else { <app-icon name="download" [size]="17" /> }
              Download backup
            </button>
          </section>

          <section class="card">
            <div class="card-head">
              <div><h2 class="card-title">Restore</h2><p class="card-sub">Database recovery is handled by Supabase.</p></div>
            </div>
            <p class="settings-copy">
              Supabase keeps managed backups of the database. To restore one, use the
              Supabase dashboard under <strong>Database → Backups</strong>. Uploaded leave
              documents are stored in the private Storage bucket and are backed up separately.
            </p>
          </section>
        </div>

        <aside class="settings-side">
          <section class="card">
            <div class="card-head"><div><h2 class="card-title">How these rules work</h2></div></div>
            <ul class="policy-list">
              <li><app-icon name="calendar" [size]="16" /><span>Weekends and holidays are never counted as working leave days.</span></li>
              <li><app-icon name="clock" [size]="16" /><span>Advance filing applies to leave types that are not marked as short-notice.</span></li>
              <li><app-icon name="users" [size]="16" /><span>Administrators review every leave request; nobody can approve their own.</span></li>
              <li><app-icon name="shield" [size]="16" /><span>All changes made here are written to the audit log.</span></li>
            </ul>
          </section>

          <section class="card">
            <div class="card-head"><div><h2 class="card-title">Data retention</h2></div></div>
            <p class="settings-copy">Leave requests, approval history and audit entries are retained for reporting. Inactive employees remain in the system so historical records stay complete.</p>
          </section>

          <section class="card">
            <div class="card-head"><div><h2 class="card-title">CIA security overview</h2></div></div>
            <p class="settings-copy">See how the system protects confidentiality, integrity and availability.</p>
            <a class="btn btn-outline btn-sm" routerLink="/admin/security"><app-icon name="shield" [size]="16" /> View security</a>
          </section>
        </aside>
      </div>
    }
  `,
})
export class Settings implements OnInit {
  private api = inject(Api);
  private session = inject(Session);
  private toast = inject(Toast);

  form: SettingsData = { company_name: '', min_advance_days: 0 };
  loading = signal(true);
  saving = signal(false);
  saveError = signal('');
  backupBusy = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      const data = await this.api.get<SettingsData>('/admin/settings');
      this.form = { ...data };
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Settings could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    if (!this.form.company_name.trim()) {
      this.saveError.set('Enter a company name.');
      return;
    }
    this.saving.set(true);
    this.saveError.set('');
    try {
      const data = await this.api.put<SettingsData>('/admin/settings', {
        company_name: this.form.company_name.trim(),
        min_advance_days: Number(this.form.min_advance_days) || 0,
      });
      this.form = { ...data };
      this.session.setCompany(data.company_name);
      this.toast.success('Settings saved.');
    } catch (err) {
      this.saveError.set(err instanceof ApiError ? err.message : 'Settings could not be saved.');
    } finally {
      this.saving.set(false);
    }
  }

  async downloadBackup(): Promise<void> {
    if (this.backupBusy()) return;
    this.backupBusy.set(true);
    try {
      const dump = await this.api.get<unknown>('/admin/backup');
      downloadJson(`elms-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`, dump);
      this.toast.success('Backup downloaded.');
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The backup could not be created.');
    } finally {
      this.backupBusy.set(false);
    }
  }
}
