import { Injectable, inject } from '@angular/core';
import { createClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { SupabaseService } from './supabase.service';
import { AuthService, toUser } from './auth.service';
import { ApiError } from './api-error';
import {
  Announcement, Balance, CalendarData, EmployeeDashboard, EmployeeDetail,
  Holiday, LeaveCheck, LeaveRequest, LeaveRules, LeaveType, MyPayslip,
  Notification, PayrollRun, PayrollRunDetail, PayslipDetail, ProfileData,
  RequestDetail, RequestPage, User, ReportData, BalanceReportItem, AuditLog,
  AdminMeta, AdminDashboard, Paged,
} from './models';

type Params = Record<string, string | number | boolean | null | undefined>;
type Row = Record<string, any>;

const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const todayISO = () => iso(new Date());
const addDays = (value: string, days: number) => {
  const d = new Date(`${value}T00:00:00`);
  d.setDate(d.getDate() + days);
  return iso(d);
};
const pad = (n: number) => String(n).padStart(2, '0');
const monthBounds = (year: number, month: number) => ({
  start: `${year}-${pad(month)}-01`,
  end: iso(new Date(year, month, 0)),
});

/**
 * Supabase implementation of the application's data API.
 *
 * Every query runs with the signed-in user's JWT, so Row Level Security is
 * the real boundary. Critical mutations (submit, review, cancel, credits) go
 * through SECURITY DEFINER PostgreSQL functions, never raw client writes.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseApi {
  private supabase = inject(SupabaseService).client;
  private auth = inject(AuthService);

  private fail(message: string, status = 400): never {
    throw new ApiError(message, status);
  }

  private check<T>(result: { data: T | null; error: { message: string } | null }): T {
    if (result.error) this.fail(result.error.message);
    return result.data as T;
  }

  private async uid(): Promise<string> {
    const user = this.auth.profile();
    if (user) return user.id;
    const { data } = await this.supabase.auth.getUser();
    if (!data.user) this.fail('Your session has ended. Please sign in again.', 401);
    return data.user.id;
  }

  private async setting(key: string, fallback = ''): Promise<string> {
    const { data } = await this.supabase.from('system_settings').select('value').eq('key', key).maybeSingle();
    return data?.value ?? fallback;
  }

  private isWeekend(value: string): boolean {
    const day = new Date(`${value}T00:00:00`).getDay();
    return day === 0 || day === 6;
  }

  private countWorkingDays(start: string, end: string, holidayDates: Set<string>): number {
    let count = 0;
    for (let d = start; d <= end; d = addDays(d, 1)) {
      if (!this.isWeekend(d) && !holidayDates.has(d)) count += 1;
    }
    return count;
  }

  private async holidayDates(): Promise<Set<string>> {
    const { data } = await this.supabase.from('holidays').select('date');
    return new Set((data || []).map((h: Row) => String(h.date)));
  }

  private async balancesFor(userId: string, year: number, gender?: string | null): Promise<Balance[]> {
    const [typesRes, entRes, appRes] = await Promise.all([
      this.supabase.from('leave_types').select('*').order('name'),
      this.supabase.from('leave_balances').select('*').eq('user_id', userId).eq('year', year),
      this.supabase
        .from('leave_applications')
        .select('leave_type_id, working_days, status, start_date')
        .eq('user_id', userId)
        .in('status', ['pending', 'approved'])
        .gte('start_date', `${year}-01-01`)
        .lte('start_date', `${year}-12-31`),
    ]);
    const types = this.check<Row[]>(typesRes as any) || [];
    const entitlements = this.check<Row[]>(entRes as any) || [];
    const applications = this.check<Row[]>(appRes as any) || [];

    const entitledMap = new Map(entitlements.map((e) => [e.leave_type_id, Number(e.entitled_days)]));
    const usage = new Map<string, { used: number; pending: number }>();
    for (const app of applications) {
      const current = usage.get(app.leave_type_id) || { used: 0, pending: 0 };
      if (app.status === 'approved') current.used += Number(app.working_days);
      else current.pending += Number(app.working_days);
      usage.set(app.leave_type_id, current);
    }

    return types
      .filter((t) => t.applies_to === 'all' || t.applies_to === gender)
      .map((t) => {
        const entitled = entitledMap.has(t.id) ? entitledMap.get(t.id)! : Number(t.default_days);
        const u = usage.get(t.id) || { used: 0, pending: 0 };
        return {
          id: t.id,
          name: t.name,
          color: t.color,
          defaultDays: Number(t.default_days),
          paid: !!t.paid,
          requiresDocument: !!t.requires_document,
          advanceExempt: !!t.advance_exempt,
          appliesTo: t.applies_to,
          active: !!t.active,
          entitled,
          used: u.used,
          pending: u.pending,
          available: Math.max(0, entitled - u.used - u.pending),
        } as Balance;
      });
  }

  private mapRequest(row: Row): LeaveRequest {
    return {
      ...row,
      type_name: row.leave_types?.name ?? row.type_name,
      type_color: row.leave_types?.color ?? row.type_color,
      type_paid: row.leave_types?.paid === undefined ? row.type_paid : (row.leave_types.paid ? 1 : 0),
      user_name: row.profiles?.full_name ?? row.user_name,
      employee_no: row.profiles?.employee_no ?? row.employee_no,
      position: row.profiles?.position ?? row.position,
      department: row.profiles?.departments?.name ?? row.department,
      reviewer_name: row.reviewer?.full_name ?? row.reviewer_name,
    } as LeaveRequest;
  }

  private requestSelect(): string {
    return '*, leave_types(name,color,paid), profiles!leave_applications_user_id_fkey(full_name,employee_no,position,department_id,manager_id,gender,departments(name)), reviewer:profiles!leave_applications_reviewed_by_fkey(full_name)';
  }

  private pageOf(total: number, page: number, size: number): number {
    return Math.max(1, Math.ceil(total / size));
  }

  /* ------------------------------------------------------------------ dispatch */
  async handle<T>(method: string, path: string, body?: any, params: Params = {}): Promise<T> {
    // ------------------------------------------------ notifications & announcements
    if (method === 'GET' && path === '/me/notifications') {
      const res = await this.supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(50);
      const items = (this.check<Row[]>(res as any) || []) as Notification[];
      const unread = items.filter((n) => !n.is_read).length;
      return { items, unread } as T;
    }

    if (method === 'POST' && path === '/me/notifications/read') {
      const uid = await this.uid();
      if (body?.all) {
        const { error } = await this.supabase.from('notifications').update({ is_read: true }).eq('user_id', uid).eq('is_read', false);
        if (error) this.fail(error.message);
      } else if (body?.id) {
        const { error } = await this.supabase.from('notifications').update({ is_read: true }).eq('id', body.id).eq('user_id', uid);
        if (error) this.fail(error.message);
      }
      const { count } = await this.supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('is_read', false);
      return { unread: count ?? 0 } as T;
    }

    if (method === 'GET' && path === '/announcements') {
      const res = await this.supabase.from('announcements').select('*').order('published_at', { ascending: false }).limit(20);
      return { items: this.check<Row[]>(res as any) || [] } as T;
    }

    if (method === 'GET' && path === '/admin/announcements') {
      const res = await this.supabase.from('announcements').select('*').order('published_at', { ascending: false });
      return { items: this.check<Row[]>(res as any) || [] } as T;
    }

    if (method === 'POST' && path === '/admin/announcements') {
      const uid = await this.uid();
      const { error } = await this.supabase.from('announcements').insert({
        title: body.title,
        body: body.body || null,
        published_at: body.published_at || todayISO(),
        created_by: uid,
      });
      if (error) this.fail(error.message);
      return { created: true } as T;
    }

    if (method === 'DELETE' && path.startsWith('/admin/announcements/')) {
      const id = path.split('/').pop();
      const { error } = await this.supabase.from('announcements').delete().eq('id', id);
      if (error) this.fail(error.message);
      return { deleted: true } as T;
    }

    // -------------------------------------------------------------- profile & password
    if (method === 'GET' && path === '/me/profile') {
      const uid = await this.uid();
      const res = await this.supabase.from('profiles').select('*, departments(name)').eq('id', uid).single();
      const row = this.check<Row>(res as any);
      return { user: toUser(row), teamCount: null, company: await this.setting('company_name', 'ELMS') } as T;
    }

    if (method === 'PUT' && path === '/me/profile') {
      const uid = await this.uid();
      const { error } = await this.supabase.from('profiles').update({ gender: body.gender || null }).eq('id', uid);
      if (error) this.fail(error.message);
      await this.auth.loadProfile();
      return { gender: body.gender || null } as T;
    }

    if (method === 'POST' && path === '/auth/password') {
      const { data } = await this.supabase.auth.getUser();
      const email = data.user?.email;
      if (!email) this.fail('Your session has ended. Please sign in again.', 401);
      if (!body.newPassword || body.newPassword.length < 8) this.fail('The new password must be at least 8 characters.');
      if (body.newPassword !== body.confirmPassword) this.fail('The new passwords do not match.');
      const reauth = await this.supabase.auth.signInWithPassword({ email, password: String(body.currentPassword || '') });
      if (reauth.error) this.fail('Your current password is incorrect.');
      const { error } = await this.supabase.auth.updateUser({ password: body.newPassword });
      if (error) this.fail(error.message);
      return { changed: true } as T;
    }

    // ---------------------------------------------------------------- settings
    if (method === 'GET' && path === '/admin/settings') {
      const rows = this.check<Row[]>(await this.supabase.from('system_settings').select('*') as any) || [];
      const map = new Map(rows.map((r) => [r.key, r.value]));
      return {
        company_name: map.get('company_name') || 'ELMS',
        min_advance_days: Number(map.get('min_advance_days') || 5),
      } as T;
    }

    if (method === 'PUT' && path === '/admin/settings') {
      const entries = [
        ['company_name', String(body.company_name || '')],
        ['min_advance_days', String(Number(body.min_advance_days) || 0)],
      ];
      for (const [key, value] of entries) {
        const { error } = await this.supabase.from('system_settings').upsert({ key, value });
        if (error) this.fail(error.message);
      }
      return { company_name: entries[0][1], min_advance_days: Number(entries[1][1]) } as T;
    }

    return this.handleLeave<T>(method, path, body, params);
  }

  /* --------------------------------------------------------- leave & calendar */
  private async handleLeave<T>(method: string, path: string, body?: any, params: Params = {}): Promise<T> {
    const rulesMatch = method === 'GET' && path === '/leave/rules';
    if (rulesMatch) {
      const uid = await this.uid();
      const profile = this.auth.profile();
      const year = new Date().getFullYear();
      const holidays = this.check<Row[]>(await this.supabase.from('holidays').select('date,name').order('date') as any) || [];
      const booked = this.check<Row[]>(await this.supabase
        .from('leave_applications')
        .select('id,start_date,end_date,status,leave_types(name)')
        .eq('user_id', uid)
        .in('status', ['pending', 'approved'])
        .gte('end_date', todayISO()) as any) || [];
      const types = this.check<Row[]>(await this.supabase.from('leave_types').select('*').eq('active', true).order('name') as any) || [];
      const minAdvanceDays = Number(await this.setting('min_advance_days', '5'));
      const maxYear = Number(this.check<Row[]>(await this.supabase.from('holidays').select('date').order('date', { ascending: false }).limit(1) as any)?.[0]?.date?.slice(0, 4) || year) + 5;
      const data: LeaveRules = {
        today: todayISO(),
        year,
        minAdvanceDays,
        minDate: addDays(todayISO(), minAdvanceDays),
        maxYear,
        types: types.filter((t) => t.applies_to === 'all' || t.applies_to === profile?.gender) as LeaveType[],
        booked: booked.map((b) => ({ id: b.id, start: b.start_date, end: b.end_date, status: b.status, type: b.leave_types?.name || 'Leave' })),
        holidays: holidays as { date: string; name: string }[],
      };
      return data as T;
    }

    if (method === 'GET' && path === '/me/dashboard') {
      const uid = await this.uid();
      const profile = this.auth.profile();
      const year = new Date().getFullYear();
      const today = todayISO();
      const [recentRes, upcomingRes, announcementsRes, company] = await Promise.all([
        this.supabase.from('leave_applications').select(this.requestSelect()).eq('user_id', uid).order('submitted_at', { ascending: false }).limit(4),
        this.supabase.from('leave_applications').select(this.requestSelect()).eq('user_id', uid).eq('status', 'approved').gte('start_date', today).order('start_date').limit(3),
        this.supabase.from('announcements').select('*').order('published_at', { ascending: false }).limit(3),
        this.setting('company_name', 'ELMS'),
      ]);
      const unreadRes = await this.supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('is_read', false);
      return {
        year,
        balances: await this.balancesFor(uid, year, profile?.gender),
        recent: (this.check<Row[]>(recentRes as any) || []).map((r) => this.mapRequest(r)),
        upcoming: (this.check<Row[]>(upcomingRes as any) || []).map((r) => this.mapRequest(r)),
        announcements: this.check<Row[]>(announcementsRes as any) || [],
        counts: await this.requestCounts(uid),
        unread: unreadRes.count ?? 0,
        company,
      } as T;
    }

    if (method === 'GET' && path === '/me/balances') {
      const uid = await this.uid();
      const year = Number(params['year']) || new Date().getFullYear();
      const profile = this.auth.profile();
      return { year, items: await this.balancesFor(uid, year, profile?.gender) } as T;
    }

    if (method === 'POST' && path === '/leave/check') {
      const uid = await this.uid();
      const start = String(body.start_date || '');
      const end = String(body.end_date || '');
      const typeId = String(body.type_id || '');
      if (!start || !end || !typeId) this.fail('Choose a leave type and dates.');
      if (end < start) this.fail('The end date cannot be before the start date.');
      if (start < todayISO()) this.fail('The start date cannot be in the past.');
      const typeRow = this.check<Row>(await this.supabase.from('leave_types').select('*').eq('id', typeId).single() as any);
      const minAdvanceDays = Number(await this.setting('min_advance_days', '5'));
      const minStart = typeRow.advance_exempt ? todayISO() : addDays(todayISO(), minAdvanceDays);
      if (start < minStart) this.fail(`This leave type must be filed at least ${minAdvanceDays} day(s) in advance. The earliest start date is ${minStart}.`);
      const holidays = await this.holidayDates();
      const days = this.countWorkingDays(start, end, holidays);
      if (days < 1) this.fail('The selected range has no working days. Weekends and holidays are not counted.');
      const profile = this.auth.profile();
      const balances = await this.balancesFor(uid, Number(start.slice(0, 4)), profile?.gender);
      const balance = balances.find((b) => b.id === typeId);
      if (!balance) this.fail('That leave type is not available for your account.');
      const overlapRes = await this.supabase
        .from('leave_applications')
        .select('id,start_date,end_date,working_days,status,leave_types(name)')
        .eq('user_id', uid)
        .in('status', ['pending', 'approved'])
        .lte('start_date', end)
        .gte('end_date', start);
      const overlap = (this.check<Row[]>(overlapRes as any) || []).map((o) => ({
        id: o.id, start_date: o.start_date, end_date: o.end_date,
        working_days: o.working_days, status: o.status, type_name: o.leave_types?.name || 'Leave',
      }));
      const result: LeaveCheck = {
        typeId,
        typeName: typeRow.name,
        days,
        entitled: balance.entitled,
        used: balance.used,
        pending: balance.pending,
        available: balance.available,
        overBalance: days > balance.available,
        overlap,
        minStart,
        documentRequired: !!typeRow.requires_document,
      };
      return result as T;
    }

    if (method === 'POST' && path === '/leave/requests' && body instanceof FormData) {
      const uid = await this.uid();
      const typeId = String(body.get('type_id') || '');
      const start = String(body.get('start_date') || '');
      const end = String(body.get('end_date') || '');
      const reason = String(body.get('reason') || '');
      const file = body.get('attachment');
      let attachmentPath: string | null = null;
      let attachmentName: string | null = null;
      if (file instanceof File && file.size > 0) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        attachmentPath = `${uid}/${crypto.randomUUID()}-${safeName}`;
        attachmentName = file.name;
        const { error: uploadError } = await this.supabase.storage
          .from('leave-documents')
          .upload(attachmentPath, file, { upsert: false });
        if (uploadError) this.fail(`The supporting document could not be uploaded: ${uploadError.message}`);
      }
      const { data, error } = await this.supabase.rpc('submit_leave_application', {
        p_type: typeId,
        p_start: start,
        p_end: end,
        p_reason: reason,
        p_attachment_path: attachmentPath,
        p_attachment_name: attachmentName,
      });
      if (error) this.fail(error.message);
      const typeRow = this.check<Row>(await this.supabase.from('leave_types').select('name').eq('id', typeId).single() as any);
      const holidays = await this.holidayDates();
      return {
        id: data, type: typeRow.name, days: this.countWorkingDays(start, end, holidays),
        start, end, reviewer: 'your administrator',
      } as T;
    }

    if (method === 'GET' && path === '/me/requests') {
      const uid = await this.uid();
      const page = Math.max(1, Number(params['page']) || 1);
      const size = Math.min(30, Math.max(1, Number(params['size']) || 10));
      const status = String(params['status'] || '');
      const q = String(params['q'] || '').trim();
      let query = this.supabase
        .from('leave_applications')
        .select(`${this.requestSelect()}`, { count: 'exact' })
        .eq('user_id', uid)
        .order('submitted_at', { ascending: false })
        .range((page - 1) * size, page * size - 1);
      if (status) query = query.eq('status', status);
      else query = query.neq('status', 'cancelled');
      if (q) query = query.or(`reason.ilike.%${q}%`);
      const { data, count, error } = await query;
      if (error) this.fail(error.message);
      const counts = await this.requestCounts(uid);
      const total = count ?? 0;
      return {
        items: (data || []).map((r: Row) => this.mapRequest(r)),
        total, page, pages: this.pageOf(total, page, size), counts,
      } as T;
    }

    const cancelMatch = path.match(/^\/me\/requests\/([^/]+)\/cancel$/);
    if (method === 'POST' && cancelMatch) {
      const { error } = await this.supabase.rpc('cancel_leave_application', { p_id: cancelMatch[1] });
      if (error) this.fail(error.message);
      return { cancelled: true } as T;
    }

    const detailMatch = path.match(/^\/requests\/([^/]+)$/);
    if (method === 'GET' && detailMatch) {
      return this.requestDetail(detailMatch[1]) as Promise<T>;
    }

    const reviewMatch = path.match(/^\/requests\/([^/]+)\/review$/);
    if (method === 'POST' && reviewMatch) {
      const { data, error } = await this.supabase.rpc('review_leave_application', {
        p_id: reviewMatch[1],
        p_action: body.action === 'approve' ? 'approve' : 'reject',
        p_comment: body.comment || null,
      });
      if (error) this.fail(error.message);
      return { status: body.action === 'approve' ? 'approved' : 'rejected', data } as T;
    }

    if (method === 'GET' && path === '/calendar') {
      const uid = await this.uid();
      const role = this.auth.profile()?.role;
      const year = Number(params['year']) || new Date().getFullYear();
      const month = Number(params['month']) || new Date().getMonth() + 1;
      const { start, end } = monthBounds(year, month);
      let query = this.supabase
        .from('leave_applications')
        .select('id,user_id,start_date,end_date,working_days,status,leave_types(name,color),profiles!leave_applications_user_id_fkey(full_name,employee_no)')
        .in('status', ['pending', 'approved'])
        .lte('start_date', end)
        .gte('end_date', start)
        .order('start_date');
      if (role !== 'admin' && role !== 'manager') query = query.eq('user_id', uid);
      const { data, error } = await query;
      if (error) this.fail(error.message);
      const holidays = this.check<Row[]>(await this.supabase.from('holidays').select('date,name').gte('date', start).lte('date', end) as any) || [];
      const events = (data || []).map((r: Row) => ({
        id: r.id, user_id: r.user_id, user_name: r.profiles?.full_name,
        employee_no: r.profiles?.employee_no, type_name: r.leave_types?.name,
        type_color: r.leave_types?.color, start_date: r.start_date, end_date: r.end_date,
        working_days: r.working_days, status: r.status,
      }));
      const conflicts: { date: string; count: number; employees: string[] }[] = [];
      for (let d = start; d <= end; d = addDays(d, 1)) {
        const names = [...new Set(events.filter((e) => e.start_date <= d && e.end_date >= d).map((e) => e.user_name))];
        if (names.length >= 2) conflicts.push({ date: d, count: names.length, employees: names });
      }
      return {
        year, month, scope: role === 'admin' ? 'all' : role === 'manager' ? 'team' : 'me',
        events, holidays, conflicts,
      } as T;
    }

    return this.handleAdmin<T>(method, path, body, params);
  }

  private async requestCounts(uid: string): Promise<{ all: number; pending: number; approved: number; rejected: number; cancelled: number }> {
    const countFor = async (status?: string) => {
      let query = this.supabase.from('leave_applications').select('id', { count: 'exact', head: true }).eq('user_id', uid);
      if (status) query = query.eq('status', status);
      else query = query.neq('status', 'cancelled');
      const { count } = await query;
      return count ?? 0;
    };
    const [all, pending, approved, rejected, cancelled] = await Promise.all([
      countFor(), countFor('pending'), countFor('approved'), countFor('rejected'), countFor('cancelled'),
    ]);
    return { all, pending, approved, rejected, cancelled };
  }

  private async requestDetail(id: string): Promise<RequestDetail> {
    const uid = await this.uid();
    const me = this.auth.profile();
    const { data, error } = await this.supabase.from('leave_applications').select(this.requestSelect()).eq('id', id).single();
    if (error || !data) this.fail(error?.message || 'Leave request not found.', 404);
    const request = this.mapRequest(data as Row);
    const [historyRes, company] = await Promise.all([
      this.supabase
        .from('leave_approvals')
        .select('*, profiles(full_name, role)')
        .eq('application_id', id)
        .order('created_at'),
      this.setting('company_name', 'ELMS'),
    ]);
    const history = (this.check<Row[]>(historyRes as any) || []).map((h) => ({
      id: h.id, action: h.action, comment: h.comment, created_at: h.created_at,
      actor_id: h.actor_id, actor_name: h.profiles?.full_name ?? null, actor_role: h.profiles?.role ?? null,
    }));
    const balances = await this.balancesFor(request.user_id, Number(String(request.start_date).slice(0, 4)), (data as Row).profiles?.gender);
    const canReview = !!me && request.status === 'pending' && request.user_id !== me.id
      && (me.role === 'admin' || (me.role === 'manager' && (data as Row).profiles?.manager_id === me.id));
    return {
      request, history, balances, teamConflicts: [],
      canReview, canCancel: request.user_id === uid && request.status === 'pending', company,
    };
  }

  /* ------------------------------------------------------------------- admin */
  private async handleAdmin<T>(method: string, path: string, body?: any, params: Params = {}): Promise<T> {
    if (method === 'GET' && path === '/admin/meta') {
      const departments = this.check<Row[]>(await this.supabase.from('departments').select('id,name').order('name') as any) || [];
      return { departments, year: new Date().getFullYear() } as T;
    }

    if (method === 'GET' && path === '/admin/employees') {
      let query = this.supabase
        .from('profiles')
        .select('*, departments(name)')
        .order('full_name');
      const q = String(params['q'] || '').trim();
      if (q) query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,employee_no.ilike.%${q}%`);
      if (params['department']) {
        const dept = await this.supabase.from('departments').select('id').eq('name', String(params['department'])).maybeSingle();
        if (dept.data) query = query.eq('department_id', dept.data.id);
      }
      if (params['role']) query = query.eq('role', String(params['role']));
      if (params['status']) query = query.eq('status', String(params['status']));
      const rows = this.check<Row[]>(await query as any) || [];
      return { items: rows.map((row) => toUser(row)) } as T;
    }

    if (method === 'POST' && path === '/admin/employees') {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || !body.name) this.fail('Name and email address are required.');
      if (password.length < 8) this.fail('Set an initial password of at least 8 characters.');

      /* A throw-away client so creating the employee never replaces the
         administrator's own session. */
      const secondary = createClient(environment.supabaseUrl, environment.supabasePublishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { data: signUp, error } = await secondary.auth.signUp({
        email,
        password,
        options: { data: { full_name: String(body.name) } },
      });
      if (error) this.fail(error.message);
      if (!signUp.user || (signUp.user.identities && signUp.user.identities.length === 0)) {
        this.fail('An account with that email address already exists.', 409);
      }

      const updates: Row = {
        full_name: String(body.name),
        position: body.position || null,
        role: ['employee', 'manager', 'admin'].includes(body.role) ? body.role : 'employee',
        gender: body.gender || null,
        hire_date: body.hire_date || null,
        monthly_salary: Number(body.monthly_salary) || 0,
        status: body.status === 'inactive' ? 'inactive' : 'active',
      };
      if (body.department) {
        const dept = await this.supabase.from('departments').select('id').ilike('name', String(body.department)).maybeSingle();
        let deptId = dept.data?.id;
        if (!deptId) {
          const created = await this.supabase.from('departments').insert({ name: String(body.department) }).select('id').single();
          if (created.error) this.fail(created.error.message);
          deptId = created.data.id;
        }
        updates['department_id'] = deptId;
      }
      if (body.employeeId) updates['employee_no'] = String(body.employeeId);

      const { data: profile, error: updateError } = await this.supabase
        .from('profiles').update(updates).eq('id', signUp.user.id).select('*, departments(name)').single();
      if (updateError) this.fail(updateError.message);
      return { user: toUser(profile as Row) } as T;
    }

    const employeeMatch = path.match(/^\/admin\/employees\/([^/]+)$/);
    if (employeeMatch && method === 'GET') {
      const id = employeeMatch[1];
      const year = Number(params['year']) || new Date().getFullYear();
      const profile = this.check<Row>(await this.supabase.from('profiles').select('*, departments(name)').eq('id', id).single() as any);
      const recent = this.check<Row[]>(await this.supabase
        .from('leave_applications')
        .select('id,start_date,end_date,working_days,status,leave_types(name)')
        .eq('user_id', id)
        .order('submitted_at', { ascending: false })
        .limit(6) as any) || [];
      return {
        user: toUser(profile),
        year,
        balances: await this.balancesFor(id, year, profile.gender),
        recent: recent.map((r) => ({
          id: r.id, start_date: r.start_date, end_date: r.end_date,
          working_days: r.working_days, status: r.status, type_name: r.leave_types?.name,
        })),
        company: await this.setting('company_name', 'ELMS'),
      } as T;
    }

    if (employeeMatch && method === 'PUT') {
      const id = employeeMatch[1];
      const updates: Row = {};
      if (body.name !== undefined) updates['full_name'] = body.name;
      if (body.position !== undefined) updates['position'] = body.position || null;
      if (body.role !== undefined) updates['role'] = body.role;
      if (body.gender !== undefined) updates['gender'] = body.gender || null;
      if (body.hire_date !== undefined) updates['hire_date'] = body.hire_date || null;
      if (body.monthly_salary !== undefined) updates['monthly_salary'] = Number(body.monthly_salary) || 0;
      if (body.status !== undefined) updates['status'] = body.status;
      if (body.department !== undefined) {
        if (body.department) {
          const dept = await this.supabase.from('departments').select('id').ilike('name', String(body.department)).maybeSingle();
          let deptId = dept.data?.id;
          if (!deptId) {
            const created = await this.supabase.from('departments').insert({ name: String(body.department) }).select('id').single();
            if (created.error) this.fail(created.error.message);
            deptId = created.data.id;
          }
          updates['department_id'] = deptId;
        } else {
          updates['department_id'] = null;
        }
      }
      let data: Row;
      if (Object.keys(updates).length) {
        const result = await this.supabase.from('profiles').update(updates).eq('id', id).select('*, departments(name)').single();
        if (result.error) this.fail(result.error.message);
        data = result.data as Row;
      } else {
        const result = await this.supabase.from('profiles').select('*, departments(name)').eq('id', id).single();
        if (result.error) this.fail(result.error.message);
        data = result.data as Row;
      }
      if (body.password) {
        if (body.password !== 'RESET') this.fail('Type RESET to send a password reset email.');
        /* Passwords are never set by the client. Send the employee a reset link. */
        const reset = await this.supabase.auth.resetPasswordForEmail(String(data.email), {
          redirectTo: `${window.location.origin}/login?recovery=1`,
        });
        if (reset.error) this.fail(reset.error.message);
      }
      return { user: toUser(data) } as T;
    }

    const entitlementMatch = path.match(/^\/admin\/employees\/([^/]+)\/entitlements$/);
    if (entitlementMatch && method === 'PUT') {
      const id = entitlementMatch[1];
      const year = Number(body.year) || new Date().getFullYear();
      for (const item of body.items || []) {
        const { error } = await this.supabase.rpc('set_leave_entitlement', {
          p_user: id, p_type: item.leave_type_id, p_year: year, p_days: Number(item.entitled_days) || 0,
        });
        if (error) this.fail(error.message);
      }
      const profile = this.check<Row>(await this.supabase.from('profiles').select('gender').eq('id', id).single() as any);
      return { year, balances: await this.balancesFor(id, year, profile.gender) } as T;
    }

    /* -------------------------------------------------------------- leave types */
    if (method === 'GET' && path === '/admin/leave-types') {
      const types = this.check<Row[]>(await this.supabase.from('leave_types').select('*').order('name') as any) || [];
      const requests = this.check<Row[]>(await this.supabase.from('leave_applications').select('leave_type_id') as any) || [];
      const counts = new Map<string, number>();
      for (const r of requests) counts.set(r.leave_type_id, (counts.get(r.leave_type_id) || 0) + 1);
      return { items: types.map((t) => ({ ...t, request_count: counts.get(t.id) || 0 })) } as T;
    }

    if (method === 'POST' && path === '/admin/leave-types') {
      const payload = this.leaveTypePayload(body);
      const { data, error } = await this.supabase.from('leave_types').insert(payload).select('id').single();
      if (error) this.fail(error.message);
      return { id: data.id } as T;
    }

    const typeMatch = path.match(/^\/admin\/leave-types\/([^/]+)$/);
    if (typeMatch && method === 'PUT') {
      const { error } = await this.supabase.from('leave_types').update(this.leaveTypePayload(body)).eq('id', typeMatch[1]);
      if (error) this.fail(error.message);
      return { id: typeMatch[1] } as T;
    }
    if (typeMatch && method === 'DELETE') {
      const id = typeMatch[1];
      const [{ count: requests }, { count: entitlements }] = await Promise.all([
        this.supabase.from('leave_applications').select('id', { count: 'exact', head: true }).eq('leave_type_id', id),
        this.supabase.from('leave_balances').select('id', { count: 'exact', head: true }).eq('leave_type_id', id),
      ]);
      if ((requests || 0) + (entitlements || 0) > 0) {
        this.fail('This leave type has existing requests or credits. Set it to inactive instead of deleting it.', 409);
      }
      const { error } = await this.supabase.from('leave_types').delete().eq('id', id);
      if (error) this.fail(error.message);
      return { deleted: true } as T;
    }

    if (method === 'POST' && path === '/admin/leave-types/import') {
      const rows = parseCsv(String(body.csv || ''));
      if (rows.length < 2) this.fail('The CSV file is empty.');
      const header = rows[0].map((h) => h.trim().toLowerCase());
      const index = (name: string) => header.indexOf(name);
      if (index('name') < 0) this.fail('The CSV must include a "name" column.');
      let created = 0;
      let updated = 0;
      const errors: string[] = [];
      for (let i = 1; i < rows.length; i += 1) {
        const row = rows[i];
        if (row.every((cell) => !cell.trim())) continue;
        const value = (name: string) => (index(name) >= 0 ? String(row[index(name)] ?? '').trim() : '');
        const name = value('name');
        if (!name) { errors.push(`Line ${i + 1}: name is required.`); continue; }
        const flag = (column: string, fallback: number) => {
          const raw = value(column).toLowerCase();
          if (!raw) return fallback;
          return ['1', 'true', 'yes', 'y'].includes(raw) ? 1 : 0;
        };
        const days = Number(value('default_days'));
        const payload = {
          name,
          color: /^#[0-9a-fA-F]{6}$/.test(value('color')) ? value('color') : '#356859',
          default_days: Number.isFinite(days) ? Math.min(365, Math.max(0, days)) : 0,
          paid: flag('paid', 1) === 1,
          requires_document: flag('requires_document', 0) === 1,
          advance_exempt: flag('advance_exempt', 0) === 1,
          applies_to: ['all', 'female', 'male'].includes(value('applies_to')) ? value('applies_to') : 'all',
          active: flag('active', 1) === 1,
        };
        const existing = await this.supabase.from('leave_types').select('id').ilike('name', name).maybeSingle();
        if (existing.data) {
          const { error } = await this.supabase.from('leave_types').update(payload).eq('id', existing.data.id);
          if (error) errors.push(`Line ${i + 1}: ${error.message}`); else updated += 1;
        } else {
          const { error } = await this.supabase.from('leave_types').insert(payload);
          if (error) errors.push(`Line ${i + 1}: ${error.message}`); else created += 1;
        }
      }
      return { created, updated, errors } as T;
    }

    /* ----------------------------------------------------------------- holidays */
    if (method === 'GET' && path === '/admin/holidays') {
      const year = Number(params['year']) || new Date().getFullYear();
      const { data, error } = await this.supabase
        .from('holidays').select('*').gte('date', `${year}-01-01`).lte('date', `${year}-12-31`).order('date');
      if (error) this.fail(error.message);
      return { year, items: data } as T;
    }
    if (method === 'POST' && path === '/admin/holidays') {
      const { data, error } = await this.supabase.from('holidays').insert({ date: body.date, name: body.name }).select('id').single();
      if (error) this.fail(error.message);
      return { id: data.id } as T;
    }
    const holidayMatch = path.match(/^\/admin\/holidays\/([^/]+)$/);
    if (holidayMatch && method === 'PUT') {
      const { error } = await this.supabase.from('holidays').update({ date: body.date, name: body.name }).eq('id', holidayMatch[1]);
      if (error) this.fail(error.message);
      return { id: holidayMatch[1] } as T;
    }
    if (holidayMatch && method === 'DELETE') {
      const { error } = await this.supabase.from('holidays').delete().eq('id', holidayMatch[1]);
      if (error) this.fail(error.message);
      return { deleted: true } as T;
    }

    /* ------------------------------------------------------- approval queue */
    if (method === 'GET' && path === '/admin/requests') {
      const uid = await this.uid();
      const page = Math.max(1, Number(params['page']) || 1);
      const size = Math.min(30, Math.max(1, Number(params['size']) || 10));
      const status = String(params['status'] || '');
      const q = String(params['q'] || '').trim();
      let query = this.supabase
        .from('leave_applications')
        .select(this.requestSelect(), { count: 'exact' })
        .neq('user_id', uid)
        .neq('status', 'cancelled')
        .order('submitted_at', { ascending: false })
        .range((page - 1) * size, page * size - 1);
      if (status) query = query.eq('status', status);
      if (q) query = query.or(`reason.ilike.%${q}%`);
      const { data, count, error } = await query;
      if (error) this.fail(error.message);
      const countFor = async (value?: string) => {
        let cq = this.supabase.from('leave_applications').select('id', { count: 'exact', head: true }).neq('user_id', uid).neq('status', 'cancelled');
        if (value) cq = cq.eq('status', value);
        const { count: c } = await cq;
        return c ?? 0;
      };
      const [all, pending, approved, rejected] = await Promise.all([countFor(), countFor('pending'), countFor('approved'), countFor('rejected')]);
      const total = count ?? 0;
      return {
        items: (data || []).map((r: Row) => this.mapRequest(r)),
        total, page, pages: this.pageOf(total, page, size),
        counts: { all, pending, approved, rejected, cancelled: 0 },
        maxConcurrentLeave: 0,
      } as T;
    }

    /* ------------------------------------------------------------ dashboard */
    if (method === 'GET' && path === '/admin/dashboard') {
      return this.adminDashboard() as Promise<T>;
    }

    if (method === 'GET' && path === '/admin/audit') {
      const page = Math.max(1, Number(params['page']) || 1);
      const size = Math.min(50, Math.max(1, Number(params['size']) || 15));
      const q = String(params['q'] || '').trim();
      const action = String(params['action'] || '');
      let query = this.supabase.from('audit_logs').select('*', { count: 'exact' }).order('created_at', { ascending: false }).range((page - 1) * size, page * size - 1);
      if (q) query = query.or(`user_name.ilike.%${q}%,action.ilike.%${q}%,details.ilike.%${q}%`);
      if (action) query = query.eq('action', action);
      const { data, count, error } = await query;
      if (error) this.fail(error.message);
      const actionRows = this.check<Row[]>(await this.supabase.from('audit_logs').select('action').limit(1000) as any) || [];
      const actions = [...new Set(actionRows.map((r) => r.action))].sort();
      const total = count ?? 0;
      return { items: data, total, page, pages: this.pageOf(total, page, size), actions } as T;
    }

    if (method === 'GET' && path === '/admin/backup') {
      const tables = ['departments', 'leave_types', 'profiles', 'leave_balances', 'leave_applications',
        'leave_approvals', 'holidays', 'notifications', 'announcements', 'audit_logs',
        'system_settings', 'payroll_runs', 'payslips'];
      const data: Record<string, unknown[]> = {};
      for (const table of tables) {
        data[table] = this.check<Row[]>(await this.supabase.from(table).select('*') as any) || [];
      }
      return {
        meta: {
          system: 'ELMS - Employee Leave Management System',
          version: 1,
          company: await this.setting('company_name', 'ELMS'),
          exported_at: new Date().toISOString(),
          storage: 'Attachments live in the private leave-documents bucket and are not included.',
        },
        data,
      } as T;
    }

    if (method === 'GET' && path === '/admin/security') {
      const [{ count: totalUsers }, { count: activeUsers }, { count: auditEntries }] = await Promise.all([
        this.supabase.from('profiles').select('id', { count: 'exact', head: true }),
        this.supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        this.supabase.from('audit_logs').select('id', { count: 'exact', head: true }),
      ]);
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { count: failedLogins } = await this.supabase.from('audit_logs').select('id', { count: 'exact', head: true }).eq('action', 'auth.login_failed').gte('created_at', since);
      return {
        sessions: 0,
        failedLogins: failedLogins ?? 0,
        auditEntries: auditEntries ?? 0,
        activeUsers: activeUsers ?? 0,
        totalUsers: totalUsers ?? 0,
        hashedPasswords: totalUsers ?? 0,
        passwordPolicy: 'Minimum 8 characters, handled by Supabase Auth.',
        sessionPolicy: 'JWT sessions refreshed by Supabase Auth; sign-out clears the local session.',
        backupPolicy: 'Use Supabase dashboard backups plus the JSON export in Settings.',
        controls: {
          confidentiality: ['Row Level Security on every protected table.', 'Role-based policies for employee, manager and administrator.', 'Supabase Auth with verified email addresses.', 'Private leave-document storage bucket.', 'Employees see only their own records.'],
          integrity: ['Server-side validation in PostgreSQL functions.', 'Database constraints and foreign keys.', 'Approval workflow with history and audit logs.', 'Protected balance calculations.', 'Role and status changes are guarded by triggers.'],
          availability: ['Supabase managed backups and point-in-time recovery.', 'Error handling with clear messages.', 'Session refresh and recovery.', 'Duplicate submission and overlap prevention.', 'Responsive interface with loading states.'],
        },
      } as T;
    }

    return this.handleReports<T>(method, path, body, params);
  }

  private leaveTypePayload(body: Row): Row {
    const name = String(body.name || '').trim();
    if (!name) this.fail('Enter a leave type name.');
    return {
      name,
      color: /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : '#356859',
      default_days: Math.min(365, Math.max(0, Number(body.default_days) || 0)),
      paid: body.paid !== false,
      requires_document: !!body.requires_document,
      advance_exempt: !!body.advance_exempt,
      applies_to: ['all', 'female', 'male'].includes(body.applies_to) ? body.applies_to : 'all',
      active: body.active !== false,
    };
  }

  private async adminDashboard(): Promise<AdminDashboard> {
    const year = new Date().getFullYear();
    const month = todayISO().slice(0, 7);
    const today = todayISO();
    const [profilesRes, appsRes, typesRes, entRes, deptRes, auditRes, settingsRes] = await Promise.all([
      this.supabase.from('profiles').select('*').order('full_name'),
      this.supabase.from('leave_applications').select(this.requestSelect()).order('submitted_at', { ascending: false }),
      this.supabase.from('leave_types').select('*'),
      this.supabase.from('leave_balances').select('*'),
      this.supabase.from('departments').select('*').order('name'),
      this.supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(7),
      this.supabase.from('system_settings').select('value').eq('key', 'company_name').maybeSingle(),
    ]);
    const profiles = this.check<Row[]>(profilesRes as any) || [];
    const apps = this.check<Row[]>(appsRes as any) || [];
    const types = this.check<Row[]>(typesRes as any) || [];
    const entitlements = this.check<Row[]>(entRes as any) || [];
    const departments = this.check<Row[]>(deptRes as any) || [];
    const audits = this.check<Row[]>(auditRes as any) || [];
    const company = (settingsRes as any).data?.value || 'ELMS';

    const active = profiles.filter((p) => p.status === 'active');
    const approvedThisYear = apps.filter((a) => a.status === 'approved' && String(a.start_date).startsWith(String(year)));
    const approvedDays = approvedThisYear.reduce((sum, a) => sum + Number(a.working_days), 0);

    let totalEntitled = 0;
    for (const person of active) {
      for (const type of types) {
        if (type.applies_to !== 'all' && type.applies_to !== person.gender) continue;
        const override = entitlements.find((e) => e.user_id === person.id && e.leave_type_id === type.id && e.year === year);
        totalEntitled += override ? Number(override.entitled_days) : Number(type.default_days);
      }
    }
    const utilization = totalEntitled > 0 ? Math.min(100, Math.round((approvedDays / totalEntitled) * 100)) : 0;

    const stats = {
      employees: profiles.filter((p) => p.role !== 'admin').length,
      active: profiles.filter((p) => p.role !== 'admin' && p.status === 'active').length,
      pending: apps.filter((a) => a.status === 'pending').length,
      approvedMonth: apps.filter((a) => a.status === 'approved' && String(a.reviewed_at || '').startsWith(month)).length,
      rejectedMonth: apps.filter((a) => a.status === 'rejected' && String(a.reviewed_at || '').startsWith(month)).length,
      onLeaveToday: apps.filter((a) => a.status === 'approved' && a.start_date <= today && a.end_date >= today).length,
    };

    return {
      stats,
      utilization,
      approvedDays,
      totalEntitled,
      departments: departments.map((d) => {
        const people = profiles.filter((p) => p.department_id === d.id && p.role !== 'admin');
        const ids = new Set(people.map((p) => p.id));
        const deptApps = apps.filter((a) => ids.has(a.user_id));
        return {
          id: d.id, name: d.name, employees: people.length,
          approvedDays: deptApps.filter((a) => a.status === 'approved').reduce((sum, a) => sum + Number(a.working_days), 0),
          pending: deptApps.filter((a) => a.status === 'pending').length,
        };
      }),
      pendingRequests: apps.filter((a) => a.status === 'pending').slice(0, 6).map((a) => this.mapRequest(a)),
      onLeaveToday: apps.filter((a) => a.status === 'approved' && a.start_date <= today && a.end_date >= today).map((a) => this.mapRequest(a)),
      recent: apps.slice(0, 5).map((a) => this.mapRequest(a)),
      audits: audits as AuditLog[],
      year,
      company,
    };
  }

  /* ----------------------------------------------------------------- reports */
  private async handleReports<T>(method: string, path: string, _body?: any, params: Params = {}): Promise<T> {
    const year = Number(params['year']) || new Date().getFullYear();
    const department = String(params['department'] || '').trim();

    if (method === 'GET' && (path === '/reports' || path === '/reports/balances')) {
      const profilesRes = await this.supabase.from('profiles').select('*, departments(name)').eq('status', 'active').order('full_name');
      let profiles = this.check<Row[]>(profilesRes as any) || [];
      if (department) profiles = profiles.filter((p) => p.departments?.name === department);
      const ids = profiles.map((p) => p.id);

      if (path === '/reports/balances') {
        const items: BalanceReportItem[] = [];
        for (const person of profiles) {
          for (const balance of await this.balancesFor(person.id, year, person.gender)) {
            items.push({
              employeeId: person.id, employeeNo: person.employee_no, name: person.full_name,
              department: person.departments?.name || 'Unassigned', typeId: balance.id,
              leaveType: balance.name, color: balance.color, entitled: balance.entitled,
              used: balance.used, pending: balance.pending, available: balance.available,
            });
          }
        }
        return { year, items } as T;
      }

      const appsRes = ids.length
        ? await this.supabase
          .from('leave_applications')
          .select('*, leave_types(name,color)')
          .in('user_id', ids)
          .gte('start_date', `${year}-01-01`)
          .lte('start_date', `${year}-12-31`)
        : { data: [], error: null } as any;
      const apps = this.check<Row[]>(appsRes as any) || [];
      const totals = { requests: 0, approved: 0, pending: 0, rejected: 0, cancelled: 0, approvedDays: 0, pendingDays: 0, approvalRate: 0, employees: profiles.length, activeEmployees: profiles.length };
      const byType = new Map<string, any>();
      const byMonth = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, approved: 0, pending: 0, rejected: 0, approvedDays: 0, pendingDays: 0 }));
      const byEmployee = new Map<string, any>();
      const byDepartment = new Map<string, any>();

      for (const person of profiles) {
        byEmployee.set(person.id, {
          id: person.id, employeeNo: person.employee_no, name: person.full_name,
          department: person.departments?.name || 'Unassigned', approved: 0, rejected: 0, pending: 0, days: 0,
        });
        const deptName = person.departments?.name || 'Unassigned';
        const dept = byDepartment.get(deptName) || { name: deptName, employees: 0, requests: 0, approvedDays: 0, pending: 0 };
        dept.employees += 1;
        byDepartment.set(deptName, dept);
      }

      for (const app of apps) {
        if (app.status === 'cancelled') { totals.cancelled += 1; continue; }
        totals.requests += 1;
        const type = byType.get(app.leave_type_id) || {
          id: app.leave_type_id, name: app.leave_types?.name, color: app.leave_types?.color, requests: 0, approvedDays: 0, pendingDays: 0,
        };
        type.requests += 1;
        if (app.status === 'approved') { totals.approved += 1; totals.approvedDays += app.working_days; type.approvedDays += app.working_days; }
        if (app.status === 'pending') { totals.pending += 1; totals.pendingDays += app.working_days; type.pendingDays += app.working_days; }
        if (app.status === 'rejected') totals.rejected += 1;
        byType.set(app.leave_type_id, type);

        const month = Number(String(app.start_date).slice(5, 7));
        if (byMonth[month - 1]) {
          if (app.status === 'approved') { byMonth[month - 1].approved += 1; byMonth[month - 1].approvedDays += app.working_days; }
          if (app.status === 'pending') { byMonth[month - 1].pending += 1; byMonth[month - 1].pendingDays += app.working_days; }
          if (app.status === 'rejected') byMonth[month - 1].rejected += 1;
        }

        const emp = byEmployee.get(app.user_id);
        if (emp) {
          if (app.status === 'approved') { emp.approved += 1; emp.days += app.working_days; }
          if (app.status === 'rejected') emp.rejected += 1;
          if (app.status === 'pending') emp.pending += 1;
        }
        const deptName = profiles.find((p) => p.id === app.user_id)?.departments?.name || 'Unassigned';
        const dept = byDepartment.get(deptName) || { name: deptName, employees: 0, requests: 0, approvedDays: 0, pending: 0 };
        dept.requests += 1;
        if (app.status === 'approved') dept.approvedDays += app.working_days;
        if (app.status === 'pending') dept.pending += 1;
        byDepartment.set(deptName, dept);
      }

      const decided = totals.approved + totals.rejected;
      totals.approvalRate = decided ? Math.round((totals.approved / decided) * 100) : 0;
      const result: ReportData = {
        year, scope: 'Company-wide', department: department || 'All departments', totals,
        byType: [...byType.values()].sort((a, b) => b.requests - a.requests),
        byMonth,
        byDepartment: [...byDepartment.values()].sort((a, b) => b.approvedDays - a.approvedDays),
        byEmployee: [...byEmployee.values()].sort((a, b) => b.days - a.days || a.name.localeCompare(b.name)),
      };
      return result as T;
    }

    return this.handlePayroll<T>(method, path, _body, params);
  }

  /* ----------------------------------------------------------------- payroll */
  private async handlePayroll<T>(method: string, path: string, body?: any, params: Params = {}): Promise<T> {
    if (method === 'GET' && path === '/payroll/runs') {
      const runs = this.check<Row[]>(await this.supabase.from('payroll_runs').select('*').order('period_start', { ascending: false }) as any) || [];
      const payslips = this.check<Row[]>(await this.supabase.from('payslips').select('run_id,gross_pay,leave_deduction,total_deductions,net_pay') as any) || [];
      const items: PayrollRun[] = runs.map((run) => {
        const slips = payslips.filter((p) => p.run_id === run.id);
        return {
          ...run,
          employees: slips.length,
          gross: slips.reduce((s, p) => s + Number(p.gross_pay), 0),
          leave_deductions: slips.reduce((s, p) => s + Number(p.leave_deduction), 0),
          deductions: slips.reduce((s, p) => s + Number(p.total_deductions), 0),
          net: slips.reduce((s, p) => s + Number(p.net_pay), 0),
        } as PayrollRun;
      });
      return {
        items,
        method: { dailyRateBasis: 261, description: 'Daily rate = monthly salary × 12 ÷ 261. Unpaid leave days are deducted from basic pay.' },
      } as T;
    }

    if (method === 'POST' && path === '/payroll/runs') {
      const month = String(body.month || '');
      const match = /^(\d{4})-(\d{2})$/.exec(month);
      if (!match) this.fail('Choose a valid payroll month.');
      const year = Number(match[1]);
      const monthNo = Number(match[2]);
      const { start, end } = monthBounds(year, monthNo);
      const existing = await this.supabase.from('payroll_runs').select('id').eq('period_start', start).maybeSingle();
      if (existing.data) this.fail('A payroll run for that month already exists.', 409);
      const label = new Date(year, monthNo - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
      const created = await this.supabase.from('payroll_runs').insert({
        period_start: start, period_end: end, label, pay_date: end, status: 'draft', created_by: await this.uid(),
      }).select('*').single();
      if (created.error) this.fail(created.error.message);
      const count = await this.generatePayslips(created.data);
      return { id: created.data.id, employees: count } as T;
    }

    const runMatch = path.match(/^\/payroll\/runs\/([^/]+)$/);
    if (runMatch && method === 'GET') {
      const run = this.check<Row>(await this.supabase.from('payroll_runs').select('*').eq('id', runMatch[1]).single() as any);
      const slips = this.check<Row[]>(await this.supabase
        .from('payslips')
        .select('*, profiles(full_name,employee_no,position,departments(name))')
        .eq('run_id', runMatch[1])
        .order('user_id') as any) || [];
      const items: Row[] = slips.map((p) => ({
        ...p, name: p.profiles?.full_name, employee_no: p.profiles?.employee_no,
        department: p.profiles?.departments?.name, position: p.profiles?.position,
      }));
      const sums = items.reduce((acc, p) => ({
        gross: acc.gross + Number(p.gross_pay), leave: acc.leave + Number(p.leave_deduction),
        deductions: acc.deductions + Number(p.total_deductions), net: acc.net + Number(p.net_pay),
      }), { gross: 0, leave: 0, deductions: 0, net: 0 });
      return {
        run: { ...run, employees: items.length, gross: sums.gross, leave_deductions: sums.leave, deductions: sums.deductions, net: sums.net },
        items,
        method: { dailyRateBasis: 261, description: 'Daily rate = monthly salary × 12 ÷ 261.' },
      } as T;
    }

    const runActionMatch = path.match(/^\/payroll\/runs\/([^/]+)\/(regenerate|finalize|pay)$/);
    if (runActionMatch && method === 'POST') {
      const [, runId, action] = runActionMatch;
      if (action === 'regenerate') {
        const run = this.check<Row>(await this.supabase.from('payroll_runs').select('*').eq('id', runId).single() as any);
        if (run.status !== 'draft') this.fail('Only draft payroll runs can be regenerated.');
        const count = await this.generatePayslips(run);
        return { employees: count } as T;
      }
      if (action === 'finalize') {
        const { error } = await this.supabase.from('payroll_runs').update({ status: 'finalized', finalized_at: new Date().toISOString() }).eq('id', runId).eq('status', 'draft');
        if (error) this.fail(error.message);
        return { status: 'finalized' } as T;
      }
      const { error } = await this.supabase.from('payroll_runs').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', runId).eq('status', 'finalized');
      if (error) this.fail(error.message);
      return { status: 'paid' } as T;
    }
    if (runMatch && method === 'DELETE') {
      const { error } = await this.supabase.from('payroll_runs').delete().eq('id', runMatch[1]).eq('status', 'draft');
      if (error) this.fail(error.message);
      return { deleted: true } as T;
    }

    const slipMatch = path.match(/^\/payroll\/payslips\/([^/]+)$/);
    if (slipMatch && method === 'PUT') {
      const current = this.check<Row>(await this.supabase.from('payslips').select('*').eq('id', slipMatch[1]).single() as any);
      const allowances = Number(body.allowances) || 0;
      const other = Number(body.other_deductions) || 0;
      const gross = Number(current.basic_pay) + allowances;
      const totalDeductions = Number(current.leave_deduction) + other;
      const { error } = await this.supabase.from('payslips').update({
        allowances, other_deductions: other, gross_pay: gross, total_deductions: totalDeductions,
        net_pay: Math.max(0, gross - totalDeductions), remarks: body.remarks || null,
      }).eq('id', slipMatch[1]);
      if (error) this.fail(error.message);
      return { updated: true } as T;
    }

    if (method === 'GET' && path === '/me/payslips') {
      const uid = await this.uid();
      const rows = this.check<Row[]>(await this.supabase
        .from('payslips')
        .select('*, payroll_runs!inner(label,period_start,period_end,pay_date,status,paid_at)')
        .eq('user_id', uid)
        .in('payroll_runs.status', ['finalized', 'paid'])
        .order('created_at', { referencedTable: 'payroll_runs', ascending: false }) as any) || [];
      const items: MyPayslip[] = rows.map((p) => ({
        id: p.id, gross_pay: p.gross_pay, total_deductions: p.total_deductions, net_pay: p.net_pay,
        unpaid_leave_days: p.unpaid_leave_days, label: p.payroll_runs.label,
        period_start: p.payroll_runs.period_start, period_end: p.payroll_runs.period_end,
        pay_date: p.payroll_runs.pay_date, status: p.payroll_runs.status, paid_at: p.payroll_runs.paid_at,
      }));
      return { items } as T;
    }

    const payslipMatch = path.match(/^\/payslips\/([^/]+)$/);
    if (payslipMatch && method === 'GET') {
      const { data, error } = await this.supabase
        .from('payslips')
        .select('*, profiles(full_name,employee_no,position,departments(name)), payroll_runs(*)')
        .eq('id', payslipMatch[1])
        .single();
      if (error || !data) this.fail(error?.message || 'Payslip not found.', 404);
      return {
        payslip: data,
        run: (data as Row).payroll_runs,
        employee: {
          name: (data as Row).profiles?.full_name,
          employee_no: (data as Row).profiles?.employee_no,
          position: (data as Row).profiles?.position,
          department: (data as Row).profiles?.departments?.name,
        },
        company: await this.setting('company_name', 'ELMS'),
      } as T;
    }

    throw new ApiError(`The Supabase integration has no handler for ${method} ${path}.`, 501);
  }

  private async generatePayslips(run: Row): Promise<number> {
    const profiles = this.check<Row[]>(await this.supabase.from('profiles').select('*').eq('status', 'active').neq('role', 'admin').gt('monthly_salary', 0) as any) || [];
    await this.supabase.from('payslips').delete().eq('run_id', run.id);
    const year = Number(String(run.period_start).slice(0, 4));
    const holidays = await this.holidayDates();
    const periodWorkDays = this.countWorkingDays(run.period_start, run.period_end, holidays);
    for (const person of profiles) {
      const apps = this.check<Row[]>(await this.supabase
        .from('leave_applications')
        .select('*, leave_types(paid)')
        .eq('user_id', person.id)
        .eq('status', 'approved')
        .gte('start_date', `${year}-01-01`)
        .lte('start_date', `${year}-12-31`) as any) || [];
      const usedByType = new Map<string, number>();
      let paid = 0;
      let unpaid = 0;
      for (const app of apps) {
        for (let d = app.start_date; d <= app.end_date; d = addDays(d, 1)) {
          if (this.isWeekend(d) || holidays.has(d)) continue;
          const count = (usedByType.get(app.leave_type_id) || 0) + 1;
          usedByType.set(app.leave_type_id, count);
          const entitled = await this.balanceEntitled(person.id, app.leave_type_id, year);
          const isUnpaid = !app.leave_types?.paid || count > entitled;
          if (d < run.period_start || d > run.period_end) continue;
          if (isUnpaid) unpaid += 1; else paid += 1;
        }
      }
      const salary = Number(person.monthly_salary) || 0;
      const daily = Math.round(((salary * 12) / 261) * 100) / 100;
      const leaveDeduction = Math.min(salary, Math.round(unpaid * daily * 100) / 100);
      const gross = salary;
      const total = leaveDeduction;
      const { error } = await this.supabase.from('payslips').insert({
        run_id: run.id, user_id: person.id, monthly_salary: salary,
        working_days: periodWorkDays, paid_leave_days: paid, unpaid_leave_days: unpaid,
        daily_rate: daily, basic_pay: salary, allowances: 0, gross_pay: gross,
        leave_deduction: leaveDeduction, other_deductions: 0, total_deductions: total,
        net_pay: Math.max(0, gross - total),
      });
      if (error) this.fail(error.message);
    }
    return profiles.length;
  }

  private async balanceEntitled(userId: string, typeId: string, year: number): Promise<number> {
    const override = await this.supabase.from('leave_balances').select('entitled_days').eq('user_id', userId).eq('leave_type_id', typeId).eq('year', year).maybeSingle();
    if (override.data) return Number(override.data.entitled_days);
    const type = await this.supabase.from('leave_types').select('default_days').eq('id', typeId).single();
    return Number(type.data?.default_days || 0);
  }
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const input = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') { cell += '"'; i += 1; } else { quoted = false; }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell); cell = '';
    } else if (ch === '\n') {
      row.push(cell); rows.push(row); row = []; cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
