export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
export const MONTHS_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAYS_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n: number) => String(n).padStart(2, '0');

export function parseISO(value: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value);
}

export function toISO(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayISO(): string {
  return toISO(new Date());
}

export function addDays(value: string, days: number): string {
  const d = parseISO(value);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

export function isWeekend(value: string): boolean {
  const day = parseISO(value).getDay();
  return day === 0 || day === 6;
}

export function fmtDate(value: string | null | undefined, mode: 'long' | 'short' | 'numeric' = 'long'): string {
  if (!value) return '—';
  const d = parseISO(value);
  if (Number.isNaN(d.getTime())) return '—';
  if (mode === 'short') return `${MONTHS_ABBR[d.getMonth()]} ${d.getDate()}`;
  if (mode === 'numeric') return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()}`;
  return `${MONTHS_ABBR[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function fmtWeekday(value: string | null | undefined): string {
  if (!value) return '—';
  return WEEKDAYS[parseISO(value).getDay()];
}

export function fmtRange(start: string | null | undefined, end: string | null | undefined): string {
  if (!start) return '—';
  if (!end || start === end) return fmtDate(start);
  const a = parseISO(start);
  const b = parseISO(end);
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return `${MONTHS_ABBR[a.getMonth()]} ${a.getDate()}–${b.getDate()}, ${b.getFullYear()}`;
  }
  if (a.getFullYear() === b.getFullYear()) {
    return `${MONTHS_ABBR[a.getMonth()]} ${a.getDate()} – ${MONTHS_ABBR[b.getMonth()]} ${b.getDate()}, ${b.getFullYear()}`;
  }
  return `${fmtDate(start)} – ${fmtDate(end)}`;
}

export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const hours = d.getHours();
  const minutes = pad(d.getMinutes());
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 || 12;
  return `${fmtDate(toISO(d))} · ${h12}:${minutes} ${ampm}`;
}

export function fmtTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const hours = d.getHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  return `${hours % 12 || 12}:${pad(d.getMinutes())} ${ampm}`;
}

export function timeAgo(value: string | null | undefined): string {
  if (!value) return '—';
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '—';
  const diff = Math.max(0, Date.now() - then);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return fmtDate(toISO(new Date(then)));
}

export function money(value: number | string | null | undefined, decimals = false): string {
  const n = Number(value) || 0;
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: decimals ? 2 : 0,
  }).format(n);
}

export function numberText(value: number | string | null | undefined, decimals = false): string {
  const n = Number(value) || 0;
  return new Intl.NumberFormat('en-PH', {
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: decimals ? 2 : 0,
  }).format(n);
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

export function daysLabel(days: number | null | undefined): string {
  const n = Number(days) || 0;
  return `${n} ${n === 1 ? 'day' : 'days'}`;
}

export function roleLabel(role: string | null | undefined): string {
  if (role === 'admin') return 'Administrator';
  return 'Employee';
}

export function statusLabel(status: string | null | undefined): string {
  if (status === 'approved') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  if (status === 'cancelled') return 'Cancelled';
  return 'Pending';
}

export function actionLabel(action: string | null | undefined): string {
  if (!action) return 'Activity';
  const labels: Record<string, string> = {
    'auth.login': 'Signed in',
    'auth.logout': 'Signed out',
    'auth.login_failed': 'Failed sign-in',
    'auth.password_changed': 'Password changed',
    'request.create': 'Leave request submitted',
    'request.approve': 'Leave request approved',
    'request.reject': 'Leave request rejected',
    'request.cancel': 'Leave request cancelled',
    'employee.add': 'Employee added',
    'employee.update': 'Employee updated',
    'employee.credits': 'Leave credits updated',
    'leave_type.add': 'Leave type added',
    'leave_type.update': 'Leave type updated',
    'leave_type.delete': 'Leave type deleted',
    'holiday.add': 'Holiday added',
    'holiday.update': 'Holiday updated',
    'holiday.delete': 'Holiday deleted',
    'announcement.add': 'Announcement published',
    'announcement.delete': 'Announcement removed',
    'settings.update': 'Settings updated',
    'profile.update': 'Profile updated',
    'backup.export': 'Backup downloaded',
    'backup.restore': 'Database restored',
    'payroll.generate': 'Payroll generated',
    'payroll.finalize': 'Payroll finalized',
    'payroll.paid': 'Payroll marked paid',
    'payroll.delete': 'Draft payroll deleted',
    'payroll.adjust': 'Payslip adjusted',
    'payroll.export': 'Payroll exported',
    'report.export': 'Report exported',
    'system.seed': 'Demo data initialized',
  };
  if (labels[action]) return labels[action];
  return action
    .replace(/[._]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function monthName(month: number, short = false): string {
  return (short ? MONTHS_ABBR : MONTHS)[Number(month) - 1] || '';
}

export function currentMonth(): number {
  return new Date().getMonth() + 1;
}

export function currentYear(): number {
  return new Date().getFullYear();
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function percent(value: number): string {
  return `${Math.max(0, Math.min(100, Math.round(value)))}%`;
}
