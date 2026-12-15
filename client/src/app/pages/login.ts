import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthError, AuthService } from '../core/auth.service';
import { Session } from '../core/session.service';
import { UI } from '../shared/ui';

type LoginMode = 'signin' | 'register' | 'verify' | 'forgot' | 'reset';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, ...UI],
  template: `
    <div class="login-page">
      <section class="login-panel">
        <div class="login-brand">
          <span class="brand-rule"></span>
          <div>
            <span class="brand-name">ELMS</span>
            <span class="brand-sub">{{ session.company() }} · Employee leave</span>
          </div>
        </div>

        <div class="login-card">
          <div class="login-heading">
            <span class="eyebrow">Employee leave management</span>
            @switch (mode()) {
              @case ('register') { <h1>Create your account</h1><p>Register with your real email address. We will send a verification code.</p> }
              @case ('verify') { <h1>Verify your email</h1><p>Enter the 6-digit code we sent to <strong>{{ email }}</strong>.</p> }
              @case ('forgot') { <h1>Reset your password</h1><p>Enter your email and we will send you a secure reset link.</p> }
              @case ('reset') { <h1>Choose a new password</h1><p>Set a new password for your account.</p> }
              @default { <h1>Welcome back</h1><p>Sign in to manage leave requests, approvals and balances.</p> }
            }
          </div>

          @if (error()) {
            <div class="notice notice-danger" role="alert">
              <app-icon name="alertCircle" [size]="18" />
              <p>{{ error() }}</p>
            </div>
          }
          @if (message()) {
            <div class="notice notice-info" role="status">
              <app-icon name="info" [size]="18" />
              <p>{{ message() }}</p>
            </div>
          }

          @switch (mode()) {
            @case ('register') {
              <form (ngSubmit)="register()" class="login-form">
                <label class="field">
                  <span class="field-label">Full name</span>
                  <input type="text" name="fullName" [(ngModel)]="fullName" autocomplete="name" required />
                </label>
                <label class="field">
                  <span class="field-label">Email address</span>
                  <input type="email" name="registerEmail" [(ngModel)]="email" autocomplete="email" placeholder="you@gmail.com" required />
                </label>
                <label class="field">
                  <span class="field-label">Password</span>
                  <input type="password" name="registerPassword" [(ngModel)]="password" autocomplete="new-password" minlength="8" required />
                  <span class="field-hint">At least 8 characters.</span>
                </label>
                <label class="field">
                  <span class="field-label">Confirm password</span>
                  <input type="password" name="confirmPassword" [(ngModel)]="confirmPassword" autocomplete="new-password" required />
                </label>
                <button type="submit" class="btn btn-primary btn-block" [disabled]="busy()">
                  @if (busy()) { <span class="btn-spinner"></span> }
                  {{ busy() ? 'Creating account…' : 'Create account' }}
                </button>
              </form>
              <p class="login-help">Already have an account? <button type="button" class="link-btn" (click)="go('signin')">Sign in</button></p>
            }

            @case ('verify') {
              <form (ngSubmit)="verify()" class="login-form">
                <label class="field">
                  <span class="field-label">Verification code</span>
                  <input
                    type="text"
                    name="otp"
                    [(ngModel)]="otp"
                    inputmode="numeric"
                    autocomplete="one-time-code"
                    maxlength="8"
                    placeholder="123456"
                    required
                    autofocus
                  />
                  <span class="field-hint">The code expires. Check your spam folder if it does not arrive.</span>
                </label>
                <button type="submit" class="btn btn-primary btn-block" [disabled]="busy()">
                  @if (busy()) { <span class="btn-spinner"></span> }
                  {{ busy() ? 'Verifying…' : 'Verify email' }}
                </button>
              </form>
              <div class="login-options login-options-split">
                <button type="button" class="link-btn" [disabled]="busy()" (click)="resend()">Resend code</button>
                <button type="button" class="link-btn" (click)="go('signin')">Back to sign in</button>
              </div>
            }

            @case ('forgot') {
              <form (ngSubmit)="forgot()" class="login-form">
                <label class="field">
                  <span class="field-label">Email address</span>
                  <input type="email" name="forgotEmail" [(ngModel)]="email" autocomplete="email" required autofocus />
                </label>
                <button type="submit" class="btn btn-primary btn-block" [disabled]="busy()">
                  @if (busy()) { <span class="btn-spinner"></span> }
                  {{ busy() ? 'Sending…' : 'Send reset link' }}
                </button>
              </form>
              <p class="login-help"><button type="button" class="link-btn" (click)="go('signin')">Back to sign in</button></p>
            }

            @case ('reset') {
              <form (ngSubmit)="resetPassword()" class="login-form">
                <label class="field">
                  <span class="field-label">New password</span>
                  <input type="password" name="newPassword" [(ngModel)]="password" autocomplete="new-password" minlength="8" required />
                </label>
                <label class="field">
                  <span class="field-label">Confirm new password</span>
                  <input type="password" name="newPasswordConfirm" [(ngModel)]="confirmPassword" autocomplete="new-password" required />
                </label>
                <button type="submit" class="btn btn-primary btn-block" [disabled]="busy()">
                  @if (busy()) { <span class="btn-spinner"></span> }
                  {{ busy() ? 'Saving…' : 'Save new password' }}
                </button>
              </form>
            }

            @default {
              <form (ngSubmit)="submit()" class="login-form">
                <label class="field">
                  <span class="field-label">Email address</span>
                  <input
                    type="email"
                    name="identifier"
                    [(ngModel)]="email"
                    autocomplete="username"
                    placeholder="you@example.com"
                    required
                    autofocus
                  />
                </label>

                <label class="field">
                  <span class="field-label">Password</span>
                  <span class="password-field">
                    <input
                      [type]="showPassword() ? 'text' : 'password'"
                      name="password"
                      [(ngModel)]="password"
                      autocomplete="current-password"
                      placeholder="Enter your password"
                      required
                    />
                    <button
                      type="button"
                      class="password-toggle"
                      (click)="showPassword.set(!showPassword())"
                      [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
                    >
                      <app-icon [name]="showPassword() ? 'eyeOff' : 'eye'" [size]="18" />
                    </button>
                  </span>
                </label>

                <div class="login-options">
                  <span class="muted">Your session stays signed in on this device.</span>
                  <button type="button" class="link-btn" (click)="go('forgot')">Forgot password?</button>
                </div>

                <button type="submit" class="btn btn-primary btn-block" [disabled]="busy()">
                  @if (busy()) { <span class="btn-spinner"></span> }
                  {{ busy() ? 'Signing in…' : 'Sign in' }}
                </button>
              </form>

              <p class="login-help">
                New employee? <button type="button" class="link-btn" (click)="go('register')">Create an account</button>
              </p>
            }
          }
        </div>

        <div class="login-foot">© {{ year }} {{ session.company() }}. Internal use only.</div>
      </section>

      <aside class="login-aside">
        <div class="aside-brand">
          <span class="aside-mark">ELMS</span>
          <span>Leave management, simplified.</span>
        </div>

        <div class="aside-body">
          <span class="eyebrow eyebrow-light">A calmer way to plan time away</span>
          <h2>Everything your team needs to take leave with confidence.</h2>
          <p>
            File requests, keep track of credits and review approvals with the context you need —
            all in one clear workspace.
          </p>

          <div class="aside-points">
            <div class="aside-point">
              <span class="aside-icon"><app-icon name="calendar" [size]="20" /></span>
              <div>
                <strong>Plan with a clear calendar</strong>
                <span>Weekends and company holidays are already handled.</span>
              </div>
            </div>
            <div class="aside-point">
              <span class="aside-icon"><app-icon name="checkCircle" [size]="20" /></span>
              <div>
                <strong>Review with context</strong>
                <span>Balances, overlaps and coverage in one place.</span>
              </div>
            </div>
            <div class="aside-point">
              <span class="aside-icon"><app-icon name="file" [size]="20" /></span>
              <div>
                <strong>Records that stay consistent</strong>
                <span>Approvals update balances, reports and payroll.</span>
              </div>
            </div>
          </div>
        </div>

        <div class="aside-foot">
          <span class="aside-line"></span>
          <p>Designed for employees and HR teams.</p>
        </div>
      </aside>
    </div>
  `,
})
export class Login implements OnInit {
  private auth = inject(AuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  readonly session = inject(Session);
  readonly year = new Date().getFullYear();

  mode = signal<LoginMode>('signin');
  error = signal('');
  message = signal('');
  busy = signal(false);
  showPassword = signal(false);

  email = '';
  password = '';
  confirmPassword = '';
  fullName = '';
  otp = '';

  async ngOnInit(): Promise<void> {
    if (this.route.snapshot.queryParamMap.get('recovery') === '1') {
      this.mode.set('reset');
    }
    try {
      await this.auth.init();
    } catch {
      /* The form will show any error when the user submits. */
    }
  }

  go(mode: LoginMode): void {
    this.mode.set(mode);
    this.error.set('');
    this.message.set('');
  }

  async submit(): Promise<void> {
    if (this.busy()) return;
    if (!this.email.trim() || !this.password) {
      this.error.set('Enter your email address and password.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.session.login(this.email, this.password);
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
      await this.router.navigateByUrl(returnUrl && returnUrl.startsWith('/') ? returnUrl : '/dashboard');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Sign in failed. Please try again.');
    } finally {
      this.busy.set(false);
    }
  }

  async register(): Promise<void> {
    if (this.busy()) return;
    if (!this.fullName.trim() || !this.email.trim()) {
      this.error.set('Enter your full name and email address.');
      return;
    }
    if (this.password.length < 8) {
      this.error.set('Choose a password of at least 8 characters.');
      return;
    }
    if (this.password !== this.confirmPassword) {
      this.error.set('The passwords do not match.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await this.auth.signUp(this.fullName, this.email, this.password);
      if (result.needsVerification) {
        this.mode.set('verify');
        this.message.set(`We sent a verification code to ${this.email}.`);
      } else {
        this.message.set('Account created.');
        await this.router.navigateByUrl('/dashboard');
      }
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    } finally {
      this.busy.set(false);
    }
  }

  async verify(): Promise<void> {
    if (this.busy()) return;
    if (!this.otp.trim()) {
      this.error.set('Enter the verification code from your email.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const user = await this.auth.verifyOtp(this.email, this.otp);
      if (user.status !== 'active') {
        await this.auth.signOut();
        this.mode.set('signin');
        this.message.set('Your email is verified. An administrator must approve your account before you can sign in.');
      } else {
        await this.router.navigateByUrl('/dashboard');
      }
    } catch (err) {
      this.error.set(err instanceof AuthError ? err.message : 'Verification failed. Please try again.');
    } finally {
      this.busy.set(false);
    }
  }

  async resend(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.resendOtp(this.email);
      this.message.set(`A new code was sent to ${this.email}.`);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'The code could not be resent.');
    } finally {
      this.busy.set(false);
    }
  }

  async forgot(): Promise<void> {
    if (!this.email.trim()) {
      this.error.set('Enter your email address.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.requestPasswordReset(this.email);
      this.message.set('If that email is registered, a password reset link has been sent.');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'The reset email could not be sent.');
    } finally {
      this.busy.set(false);
    }
  }

  async resetPassword(): Promise<void> {
    if (this.password.length < 8) {
      this.error.set('Choose a password of at least 8 characters.');
      return;
    }
    if (this.password !== this.confirmPassword) {
      this.error.set('The passwords do not match.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.updatePassword(this.password);
      await this.auth.signOut();
      this.message.set('Your password was updated. You can now sign in.');
      this.mode.set('signin');
      this.password = '';
      this.confirmPassword = '';
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'The password could not be updated.');
    } finally {
      this.busy.set(false);
    }
  }
}
