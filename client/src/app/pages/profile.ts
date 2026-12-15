import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import { ProfileData } from '../core/models';
import { roleLabel } from '../core/format';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [FormsModule, ...UI],
  template: `
    <app-page-head title="My profile" sub="Your account information, employment details and security settings." />

    @if (loading()) {
      <app-loading label="Loading your profile…" />
    } @else if (profile(); as data) {
      <div class="profile-layout">
        <aside class="profile-side">
          <section class="card profile-card">
            <app-avatar [name]="data.user.name" [size]="72" />
            <h2>{{ data.user.name }}</h2>
            <span class="profile-position">{{ data.user.position || 'Employee' }}</span>
            <div class="profile-tags">
              <app-role [role]="data.user.role" />
              <app-status [status]="data.user.status" />
            </div>
            <div class="profile-meta">
              <div><span>Employee number</span><strong>{{ data.user.employeeId }}</strong></div>
              <div><span>Department</span><strong>{{ data.user.department || 'Unassigned' }}</strong></div>
            </div>
          </section>
        </aside>

        <div class="profile-main">
          <section class="card">
            <div class="card-head">
              <div><h2 class="card-title">Account details</h2><p class="card-sub">Managed by your HR administrator.</p></div>
            </div>
            <div class="profile-detail-grid">
              <div><span>Email address</span><strong>{{ data.user.email }}</strong></div>
              <div><span>Username</span><strong>{{ data.user.username }}</strong></div>
              <div><span>Role</span><strong>{{ roleText(data.user.role) }}</strong></div>
              <div><span>Account status</span><strong>{{ data.user.status === 'active' ? 'Active' : 'Inactive' }}</strong></div>
              <div><span>Hire date</span><strong>{{ data.user.hireDate ? (data.user.hireDate | fdate) : '—' }}</strong></div>
              <div><span>Member since</span><strong>{{ data.user.createdAt ? (data.user.createdAt | fdate) : '—' }}</strong></div>
            </div>
            <p class="form-note">To change your name, email, username, role or department, contact your HR administrator.</p>
          </section>

          <section class="card">
            <div class="card-head">
              <div><h2 class="card-title">Personal information</h2><p class="card-sub">Used for leave types that apply to a specific gender.</p></div>
            </div>
            <div class="inline-form">
              <label class="field">
                <span class="field-label">Gender</span>
                <select [ngModel]="gender()" (ngModelChange)="gender.set($event)" name="gender">
                  <option value="">Prefer not to say</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </select>
              </label>
              <button type="button" class="btn btn-primary" [disabled]="genderBusy()" (click)="saveGender()">
                @if (genderBusy()) { <span class="btn-spinner"></span> }
                Save changes
              </button>
            </div>
          </section>

          <section class="card">
            <div class="card-head">
              <div><h2 class="card-title">Change password</h2><p class="card-sub">Use at least 8 characters. You will stay signed in after the change.</p></div>
            </div>

            @if (passwordError()) {
              <div class="notice notice-danger" role="alert">
                <app-icon name="alertCircle" [size]="18" />
                <p>{{ passwordError() }}</p>
              </div>
            }

            <form class="password-form" (ngSubmit)="changePassword()">
              <label class="field">
                <span class="field-label">Current password</span>
                <input type="password" name="current" [(ngModel)]="currentPassword" autocomplete="current-password" required />
              </label>
              <div class="form-row">
                <label class="field">
                  <span class="field-label">New password</span>
                  <input type="password" name="new" [(ngModel)]="newPassword" autocomplete="new-password" minlength="8" required />
                </label>
                <label class="field">
                  <span class="field-label">Confirm new password</span>
                  <input type="password" name="confirm" [(ngModel)]="confirmPassword" autocomplete="new-password" minlength="8" required />
                </label>
              </div>
              <div class="form-actions form-actions-left">
                <button type="submit" class="btn btn-primary" [disabled]="passwordBusy()">
                  @if (passwordBusy()) { <span class="btn-spinner"></span> }
                  Update password
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    } @else {
      <div class="card card-pad"><app-empty icon="user" title="Profile unavailable" message="Your profile could not be loaded." /></div>
    }
  `,
})
export class Profile implements OnInit {
  private api = inject(Api);
  private session = inject(Session);
  private toast = inject(Toast);

  profile = signal<ProfileData | null>(null);
  loading = signal(true);
  gender = signal('');
  genderBusy = signal(false);
  passwordBusy = signal(false);
  passwordError = signal('');

  currentPassword = '';
  newPassword = '';
  confirmPassword = '';

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const data = await this.api.get<ProfileData>('/me/profile');
      this.profile.set(data);
      this.gender.set(data.user.gender || '');
      if (data.company) this.session.setCompany(data.company);
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Your profile could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  roleText(role: string): string {
    return roleLabel(role);
  }

  async saveGender(): Promise<void> {
    if (this.genderBusy()) return;
    this.genderBusy.set(true);
    try {
      await this.api.put('/me/profile', { gender: this.gender() || null });
      this.toast.success('Personal information updated.');
      await this.session.refresh();
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Your changes could not be saved.');
    } finally {
      this.genderBusy.set(false);
    }
  }

  async changePassword(): Promise<void> {
    if (this.passwordBusy()) return;
    this.passwordError.set('');
    if (!this.currentPassword || !this.newPassword || !this.confirmPassword) {
      this.passwordError.set('Complete all three password fields.');
      return;
    }
    if (this.newPassword.length < 8) {
      this.passwordError.set('The new password must be at least 8 characters.');
      return;
    }
    if (this.newPassword !== this.confirmPassword) {
      this.passwordError.set('The new passwords do not match.');
      return;
    }
    this.passwordBusy.set(true);
    try {
      await this.api.post('/auth/password', {
        currentPassword: this.currentPassword,
        newPassword: this.newPassword,
        confirmPassword: this.confirmPassword,
      });
      this.currentPassword = '';
      this.newPassword = '';
      this.confirmPassword = '';
      this.toast.success('Password updated.');
      await this.session.refresh();
    } catch (err) {
      this.passwordError.set(err instanceof ApiError ? err.message : 'Your password could not be changed.');
    } finally {
      this.passwordBusy.set(false);
    }
  }
}
