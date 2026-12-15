export type Role = 'employee' | 'manager' | 'admin';
export type ReqStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type AccountStatus = 'active' | 'inactive';

export interface User {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  username: string;
  role: Role;
  position: string | null;
  departmentId: string | null;
  department: string | null;
  managerId: string | null;
  managerName: string | null;
  gender: 'female' | 'male' | null;
  hireDate: string | null;
  status: AccountStatus;
  createdAt?: string;
  monthlySalary?: number;
}

export interface LeaveType {
  id: string;
  name: string;
  color: string;
  default_days: number;
  paid: number;
  requires_document: number;
  advance_exempt: number;
  applies_to: 'all' | 'female' | 'male';
  active: number;
  request_count?: number;
}

export interface Balance {
  id: string;
  name: string;
  color: string;
  defaultDays: number;
  paid: boolean;
  requiresDocument: boolean;
  advanceExempt: boolean;
  appliesTo: string;
  active: boolean;
  entitled: number;
  used: number;
  pending: number;
  available: number;
}

export interface LeaveRequest {
  id: string;
  user_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  working_days: number;
  reason: string;
  attachment?: string | null;
  attachment_name?: string | null;
  status: ReqStatus;
  submitted_at: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  review_comment?: string | null;
  cancelled_at?: string | null;
  type_name?: string;
  type_color?: string;
  type_paid?: number;
  user_name?: string;
  employee_no?: string;
  position?: string | null;
  manager_id?: string | null;
  department?: string | null;
  manager_name?: string | null;
  reviewer_name?: string | null;
  teamConflicts?: TeamConflict[];
}

export interface TeamConflict {
  id: string;
  user_name: string;
  type_name: string;
  start_date: string;
  end_date: string;
  status?: string;
  working_days?: number;
}

export interface HistoryItem {
  id: string;
  action: string;
  comment: string | null;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
}

export interface RequestDetail {
  request: LeaveRequest;
  history: HistoryItem[];
  balances: Balance[];
  teamConflicts: TeamConflict[];
  canReview: boolean;
  canCancel: boolean;
  company: string;
}

export interface RequestCounts {
  all: number;
  pending: number;
  approved: number;
  rejected: number;
  cancelled: number;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pages: number;
}

export interface RequestPage extends Paged<LeaveRequest> {
  counts: RequestCounts;
}

export interface Announcement {
  id: string;
  title: string;
  body: string | null;
  published_at: string;
  created_by: string | null;
  created_at: string;
}

export interface Holiday {
  id: string;
  date: string;
  name: string;
  created_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  body: string | null;
  link: string | null;
  is_read: number;
  created_at: string;
}

export interface SessionPayload {
  user: User | null;
  unread?: number;
  pendingApprovals?: number;
  company?: string;
}

export interface LeaveRules {
  today: string;
  year: number;
  minAdvanceDays: number;
  minDate: string;
  maxYear: number;
  types: LeaveType[];
  booked: { id: string; start: string; end: string; status: string; type: string }[];
  holidays: { date: string; name: string }[];
}

export interface LeaveCheck {
  typeId: string;
  typeName: string;
  days: number;
  entitled: number;
  used: number;
  pending: number;
  available: number;
  overBalance: boolean;
  overlap: { id: string; start_date: string; end_date: string; working_days: number; status: string; type_name: string }[];
  minStart: string;
  documentRequired: boolean;
}

export interface EmployeeDashboard {
  year: number;
  balances: Balance[];
  recent: LeaveRequest[];
  upcoming: LeaveRequest[];
  announcements: Announcement[];
  counts: RequestCounts;
  unread: number;
  company: string;
}

export interface RecentApproval {
  id: string;
  status: 'approved' | 'rejected';
  start_date: string;
  end_date: string;
  working_days: number;
  reviewed_at: string | null;
  user_name: string;
  type_name: string;
  reviewer_name: string | null;
}

export interface ManagerDashboard {
  stats: {
    pending: number;
    team: number;
    onLeaveToday: number;
    upcoming: number;
    approvedMonth: number;
    rejectedMonth: number;
  };
  pendingRequests: LeaveRequest[];
  onLeaveToday: LeaveRequest[];
  upcoming: LeaveRequest[];
  recent: RecentApproval[];
  conflicts: { date: string; count: number; employees: string[] }[];
  maxConcurrentLeave: number;
  today: string;
}

export interface AuditLog {
  id: string;
  user_id: string | null;
  user_name: string | null;
  role: string | null;
  action: string;
  entity: string | null;
  entity_id: string | null;
  details: string | null;
  ip: string | null;
  created_at: string;
}

export interface AdminDashboard {
  stats: {
    employees: number;
    active: number;
    pending: number;
    approvedMonth: number;
    rejectedMonth: number;
    onLeaveToday: number;
  };
  utilization: number;
  approvedDays: number;
  totalEntitled: number;
  departments: { id: string; name: string; employees: number; approvedDays: number; pending: number }[];
  pendingRequests: LeaveRequest[];
  onLeaveToday: LeaveRequest[];
  recent: LeaveRequest[];
  audits: AuditLog[];
  year: number;
  company: string;
}

export interface CalEvent {
  id: string;
  user_id: string;
  user_name: string;
  employee_no: string;
  type_name: string;
  type_color: string;
  start_date: string;
  end_date: string;
  working_days: number;
  status: ReqStatus;
}

export interface CalendarData {
  year: number;
  month: number;
  scope: 'me' | 'team' | 'all';
  events: CalEvent[];
  holidays: { date: string; name: string }[];
  conflicts: { date: string; count: number; employees: string[] }[];
}

export interface TeamMember {
  id: string;
  employee_no: string;
  name: string;
  email: string;
  position: string | null;
  role: Role;
  status: AccountStatus;
  department: string | null;
  manager_name: string | null;
  balances: Balance[];
  availableTotal: number;
  onLeaveToday: { id: string; start_date: string; end_date: string; type_name: string } | null;
  nextLeave: { id: string; start_date: string; end_date: string; type_name: string } | null;
  pendingCount: number;
}

export interface MetaDepartment {
  id: string;
  name: string;
}

export interface AdminMeta {
  departments: MetaDepartment[];
  year: number;
}

export interface EmployeeDetail {
  user: User;
  year: number;
  balances: Balance[];
  recent: { id: string; start_date: string; end_date: string; working_days: number; status: ReqStatus; type_name: string }[];
  company: string;
}

export interface ReportTotals {
  requests: number;
  approved: number;
  pending: number;
  rejected: number;
  cancelled: number;
  approvedDays: number;
  pendingDays: number;
  approvalRate: number;
  employees: number;
  activeEmployees: number;
}

export interface ReportTypeRow {
  id: string;
  name: string;
  color: string;
  requests: number;
  approvedDays: number;
  pendingDays: number;
}

export interface ReportMonthRow {
  month: number;
  approved: number;
  pending: number;
  rejected: number;
  approvedDays: number;
  pendingDays: number;
}

export interface ReportDepartmentRow {
  name: string;
  employees: number;
  requests: number;
  approvedDays: number;
  pending: number;
}

export interface ReportEmployeeRow {
  id: string;
  employeeNo: string;
  name: string;
  department: string;
  approved: number;
  rejected: number;
  pending: number;
  days: number;
}

export interface ReportData {
  year: number;
  scope: string;
  department: string;
  totals: ReportTotals;
  byType: ReportTypeRow[];
  byMonth: ReportMonthRow[];
  byDepartment: ReportDepartmentRow[];
  byEmployee: ReportEmployeeRow[];
}

export interface BalanceReportItem {
  employeeId: string;
  employeeNo: string;
  name: string;
  department: string;
  typeId: string;
  leaveType: string;
  color: string;
  entitled: number;
  used: number;
  pending: number;
  available: number;
}

export interface PayrollRun {
  id: string;
  period_start: string;
  period_end: string;
  label: string;
  pay_date: string | null;
  status: 'draft' | 'finalized' | 'paid';
  created_by: string | null;
  created_at: string;
  finalized_at: string | null;
  paid_at: string | null;
  employees: number;
  gross: number;
  leave_deductions: number;
  deductions: number;
  net: number;
}

export interface Payslip {
  id: string;
  run_id: string;
  user_id: string;
  monthly_salary: number;
  working_days: number;
  paid_leave_days: number;
  unpaid_leave_days: number;
  daily_rate: number;
  basic_pay: number;
  allowances: number;
  gross_pay: number;
  leave_deduction: number;
  other_deductions: number;
  total_deductions: number;
  net_pay: number;
  remarks: string | null;
  name?: string;
  employee_no?: string;
  department?: string | null;
  position?: string | null;
}

export interface PayrollRunDetail {
  run: PayrollRun;
  items: Payslip[];
  method: { dailyRateBasis: number; description: string };
}

export interface MyPayslip {
  id: string;
  gross_pay: number;
  total_deductions: number;
  net_pay: number;
  unpaid_leave_days: number;
  label: string;
  period_start: string;
  period_end: string;
  pay_date: string | null;
  status: 'finalized' | 'paid';
  paid_at: string | null;
}

export interface PayslipDetail {
  payslip: Payslip;
  run: PayrollRun;
  employee: { name: string; employee_no: string; position: string | null; department: string | null };
  company: string;
}

export interface ProfileData {
  user: User;
  teamCount: number | null;
  company: string;
}
