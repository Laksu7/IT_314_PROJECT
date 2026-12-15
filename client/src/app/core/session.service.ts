import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { SupabaseService } from './supabase.service';
import { SessionPayload } from './models';

/**
 * Session facade over Supabase Auth.
 * Keeps the rest of the application on the same small API it always used.
 */
@Injectable({ providedIn: 'root' })
export class Session {
  private auth = inject(AuthService);
  private supabase = inject(SupabaseService).client;
  private router = inject(Router);

  readonly company = signal('ELMS');
  readonly unread = signal(0);
  readonly pendingApprovals = signal(0);

  readonly user = computed(() => this.auth.profile());
  readonly role = computed(() => this.user()?.role ?? null);
  readonly isAdmin = computed(() => this.role() === 'admin');
  readonly isManager = computed(() => this.role() === 'manager');
  readonly isEmployee = computed(() => this.role() === 'employee');
  readonly canApply = computed(
    () => (this.role() === 'employee' || this.role() === 'manager') && this.user()?.status === 'active',
  );

  async init(): Promise<void> {
    await this.auth.init();
    await this.refreshMeta();
  }

  async login(identifier: string, password: string, _remember = false): Promise<SessionPayload> {
    const user = await this.auth.signIn(identifier, password);
    await this.refreshMeta();
    return { user, company: this.company() };
  }

  async logout(): Promise<void> {
    await this.auth.signOut();
    this.unread.set(0);
    this.pendingApprovals.set(0);
    await this.router.navigate(['/login']);
  }

  /** Refresh the profile and the badge counts without disturbing the page. */
  async refresh(): Promise<void> {
    try {
      await this.auth.loadProfile();
      await this.refreshMeta();
    } catch {
      /* Expired sessions are handled by the Supabase client. */
    }
  }

  setCompany(name: string): void {
    if (name) this.company.set(name);
  }

  clear(redirect = false): void {
    void this.auth.signOut();
    this.unread.set(0);
    this.pendingApprovals.set(0);
    if (redirect) void this.router.navigate(['/login']);
  }

  private async refreshMeta(): Promise<void> {
    const { data: setting } = await this.supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'company_name')
      .maybeSingle();
    if (setting?.value) this.company.set(setting.value);

    const user = this.user();
    if (!user) {
      this.unread.set(0);
      this.pendingApprovals.set(0);
      return;
    }

    const { count } = await this.supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_read', false);
    this.unread.set(count ?? 0);

    if (user.role === 'admin' || user.role === 'manager') {
      const { count: pending } = await this.supabase
        .from('leave_applications')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')
        .neq('user_id', user.id);
      this.pendingApprovals.set(pending ?? 0);
    } else {
      this.pendingApprovals.set(0);
    }
  }
}
