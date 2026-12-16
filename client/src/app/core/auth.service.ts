import { Injectable, inject, signal } from '@angular/core';
import type { AuthChangeEvent, Session as SupabaseSession } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';
import { User } from './models';

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthError';
  }
}

type ProfileRow = {
  id: string;
  employee_no: string;
  full_name: string;
  email: string;
  role: User['role'];
  status: User['status'];
  department_id: string | null;
  manager_id: string | null;
  position: string | null;
  gender: User['gender'];
  hire_date: string | null;
  monthly_salary: number | string | null;
  created_at: string;
  departments?: { name: string } | { name: string }[] | null;
};

function friendly(message: string): string {
  const text = message.toLowerCase();
  if (text.includes('invalid login credentials')) return 'Incorrect email or password.';
  if (text.includes('email not confirmed')) return 'Please verify your email address before signing in.';
  if (text.includes('user already registered') || text.includes('already been registered')) {
    return 'An account with that email address already exists.';
  }
  if (text.includes('rate limit') || text.includes('too many') || text.includes('security purposes') || text.includes('after')) {
    return 'Too many attempts. Please wait a few minutes before trying again.';
  }
  if (text.includes('password should be')) return 'Choose a stronger password (at least 8 characters).';
  if (text.includes('weak password')) return 'Choose a stronger password (at least 8 characters).';
  return message;
}

export function toUser(row: ProfileRow | Record<string, any>): User {
  const department = Array.isArray(row.departments) ? row.departments[0]?.name : row.departments?.name;
  return {
    id: row.id,
    employeeId: row.employee_no,
    name: row.full_name,
    email: row.email,
    username: row.email.split('@')[0],
    role: row.role,
    position: row.position ?? null,
    departmentId: row.department_id ?? null,
    department: department ?? null,
    managerId: row.manager_id ?? null,
    managerName: null,
    gender: row.gender ?? null,
    hireDate: row.hire_date ?? null,
    status: row.status,
    createdAt: row.created_at,
    monthlySalary: Number(row.monthly_salary) || 0,
  };
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private supabase = inject(SupabaseService).client;

  readonly session = signal<SupabaseSession | null>(null);
  readonly profile = signal<User | null>(null);
  readonly ready = signal(false);

  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    const { data } = await this.supabase.auth.getSession();
    this.session.set(data.session ?? null);
    if (data.session) await this.loadProfile();
    this.supabase.auth.onAuthStateChange((event: AuthChangeEvent, session) => {
      this.session.set(session);
      /* Never await Supabase inside this callback: defer the profile reload. */
      setTimeout(() => {
        if (event === 'SIGNED_OUT') this.profile.set(null);
        else if (session) void this.loadProfile();
      }, 0);
    });
    this.ready.set(true);
  }

  async loadProfile(): Promise<User | null> {
    const { data: userData } = await this.supabase.auth.getUser();
    const id = userData.user?.id;
    if (!id) {
      this.profile.set(null);
      return null;
    }
    const { data, error } = await this.supabase
      .from('profiles')
      .select('*, departments(name)')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new AuthError(friendly(error.message));
    const user = data ? toUser(data as ProfileRow) : null;
    this.profile.set(user);
    return user;
  }

  async signIn(email: string, password: string): Promise<User> {
    const { error } = await this.supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new AuthError(friendly(error.message));
    const user = await this.loadProfile();
    if (!user) throw new AuthError('Your profile could not be found. Please contact the administrator.');
    return user;
  }

  async signUp(fullName: string, email: string, password: string): Promise<{ needsVerification: boolean }> {
    const { data, error } = await this.supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: fullName.trim() } },
    });
    if (error) throw new AuthError(friendly(error.message));
    return { needsVerification: !data.session };
  }

  async verifyOtp(email: string, token: string): Promise<User> {
    const { error } = await this.supabase.auth.verifyOtp({
      email: email.trim(),
      token: token.trim(),
      type: 'signup',
    });
    if (error) throw new AuthError(friendly(error.message));
    const user = await this.loadProfile();
    if (!user) throw new AuthError('Your profile could not be found. Please contact the administrator.');
    return user;
  }

  async resendOtp(email: string): Promise<void> {
    const { error } = await this.supabase.auth.resend({ type: 'signup', email: email.trim() });
    if (error) throw new AuthError(friendly(error.message));
  }

  async requestPasswordReset(email: string): Promise<void> {
    const redirectTo = `${window.location.origin}/login?recovery=1`;
    const { error } = await this.supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    if (error) throw new AuthError(friendly(error.message));
  }

  async updatePassword(password: string): Promise<void> {
    const { error } = await this.supabase.auth.updateUser({ password });
    if (error) throw new AuthError(friendly(error.message));
  }

  async signOut(): Promise<void> {
    await this.supabase.auth.signOut();
    this.session.set(null);
    this.profile.set(null);
  }

  async accessToken(): Promise<string | null> {
    const { data } = await this.supabase.auth.getSession();
    return data.session?.access_token ?? null;
  }
}
