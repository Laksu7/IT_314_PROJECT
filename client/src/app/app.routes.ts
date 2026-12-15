import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/guards';
import { Shell } from './layout/shell';

const staff = roleGuard('employee', 'admin');
const reviewer = roleGuard('admin');
const admin = roleGuard('admin');

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    title: 'Sign in · ELMS',
    loadComponent: () => import('./pages/login').then((m) => m.Login),
  },
  {
    path: '',
    component: Shell,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Dashboard · ELMS', loadComponent: () => import('./pages/dashboard').then((m) => m.Dashboard) },
      { path: 'apply', canActivate: [staff], title: 'Apply for leave · ELMS', loadComponent: () => import('./pages/apply').then((m) => m.Apply) },
      { path: 'requests', canActivate: [staff], title: 'My requests · ELMS', loadComponent: () => import('./pages/requests').then((m) => m.MyRequests) },
      { path: 'requests/:id', title: 'Leave request · ELMS', loadComponent: () => import('./pages/request-detail').then((m) => m.RequestDetail) },
      { path: 'requests/:id/form', title: 'Leave application form · ELMS', loadComponent: () => import('./pages/leave-form').then((m) => m.LeaveForm) },
      { path: 'calendar', title: 'Leave calendar · ELMS', loadComponent: () => import('./pages/calendar').then((m) => m.CalendarPage) },
      { path: 'notifications', title: 'Notifications · ELMS', loadComponent: () => import('./pages/notifications').then((m) => m.NotificationsPage) },
      { path: 'profile', title: 'My profile · ELMS', loadComponent: () => import('./pages/profile').then((m) => m.Profile) },
      { path: 'payslips', title: 'Payslips · ELMS', loadComponent: () => import('./pages/payslips').then((m) => m.Payslips) },
      { path: 'payslips/:id', title: 'Payslip · ELMS', loadComponent: () => import('./pages/payslip-detail').then((m) => m.PayslipDetailPage) },
      { path: 'approvals', canActivate: [reviewer], title: 'Approvals · ELMS', loadComponent: () => import('./pages/approvals').then((m) => m.Approvals) },
      { path: 'reports', canActivate: [reviewer], title: 'Reports · ELMS', loadComponent: () => import('./pages/reports').then((m) => m.Reports) },
      { path: 'admin/employees', canActivate: [admin], title: 'Employees · ELMS', loadComponent: () => import('./pages/employees').then((m) => m.Employees) },
      { path: 'admin/leave-types', canActivate: [admin], title: 'Leave types · ELMS', loadComponent: () => import('./pages/leave-types').then((m) => m.LeaveTypes) },
      { path: 'admin/security', canActivate: [admin], title: 'Security · ELMS', loadComponent: () => import('./pages/security').then((m) => m.Security) },
      { path: 'admin/holidays', canActivate: [admin], title: 'Holidays · ELMS', loadComponent: () => import('./pages/holidays').then((m) => m.Holidays) },
      { path: 'admin/announcements', canActivate: [admin], title: 'Announcements · ELMS', loadComponent: () => import('./pages/announcements').then((m) => m.AnnouncementsPage) },
      { path: 'admin/audit', canActivate: [admin], title: 'Audit log · ELMS', loadComponent: () => import('./pages/audit').then((m) => m.AuditLog) },
      { path: 'admin/settings', canActivate: [admin], title: 'Settings · ELMS', loadComponent: () => import('./pages/settings').then((m) => m.Settings) },
      { path: 'payroll', canActivate: [admin], title: 'Payroll · ELMS', loadComponent: () => import('./pages/payroll').then((m) => m.Payroll) },
      { path: 'payroll/:id', canActivate: [admin], title: 'Payroll run · ELMS', loadComponent: () => import('./pages/payroll-run').then((m) => m.PayrollRun) },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
