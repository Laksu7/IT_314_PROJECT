import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterOutlet, NavigationEnd } from '@angular/router';
import { filter, interval } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Session } from '../core/session.service';
import { Api } from '../core/api.service';
import { Notification } from '../core/models';
import { roleLabel } from '../core/format';
import { UI } from '../shared/ui';

interface NavItem {
  path: string;
  label: string;
  icon: string;
  badge?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/apply': 'Apply for leave',
  '/requests': 'My leave requests',
  '/calendar': 'Leave calendar',
  '/notifications': 'Notifications',
  '/profile': 'My profile',
  '/payslips': 'Payslips',
  '/approvals': 'Approvals',
  '/reports': 'Reports',
  '/admin/employees': 'Employees',
  '/admin/leave-types': 'Leave types',
  '/admin/holidays': 'Holidays',
  '/admin/announcements': 'Announcements',
  '/admin/audit': 'Audit log',
  '/admin/security': 'Security',
  '/admin/settings': 'Settings',
  '/payroll': 'Payroll',
};

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, ...UI],
  template: `
    <div class="app-shell" [class.nav-open]="navOpen()">
      <button class="nav-backdrop" type="button" aria-label="Close navigation" (click)="navOpen.set(false)"></button>

      <aside class="sidebar">
        <a class="brand" routerLink="/dashboard" (click)="navOpen.set(false)">
          <span class="brand-rule"></span>
          <span class="brand-copy">
            <span class="brand-name">ELMS</span>
            <span class="brand-sub">Employee leave</span>
          </span>
        </a>

        <nav class="side-nav" aria-label="Main navigation">
          @for (group of groups(); track group.label) {
            <div class="nav-group">
              <div class="nav-label">{{ group.label }}</div>
              @for (item of group.items; track item.path) {
                <a
                  class="nav-link"
                  [class.nav-link-active]="isActive(item.path)"
                  [routerLink]="item.path"
                  (click)="navOpen.set(false)"
                  [attr.aria-current]="isActive(item.path) ? 'page' : null"
                >
                  <app-icon [name]="item.icon" [size]="18" />
                  <span>{{ item.label }}</span>
                  @if (item.badge && session.pendingApprovals() > 0) {
                    <span class="nav-badge">{{ session.pendingApprovals() }}</span>
                  }
                </a>
              }
            </div>
          }
        </nav>

        <div class="sidebar-foot">
          <a class="sidebar-user" routerLink="/profile" (click)="navOpen.set(false)">
            <app-avatar [name]="session.user()?.name || ''" [size]="34" />
            <span class="sidebar-user-copy">
              <strong>{{ session.user()?.name }}</strong>
              <span>{{ role() }}</span>
            </span>
            <app-icon name="chevronRight" [size]="15" />
          </a>
        </div>
      </aside>

      <div class="app-main">
        <header class="topbar">
          <button class="icon-btn menu-btn" type="button" (click)="navOpen.set(true)" aria-label="Open navigation">
            <app-icon name="menu" [size]="21" />
          </button>
          <div class="topbar-heading">
            <span class="topbar-title">{{ pageTitle() }}</span>
            <span class="topbar-company">{{ session.company() }}</span>
          </div>

          <div class="topbar-actions">
            <div class="pop-anchor">
              <button
                class="icon-btn bell-btn"
                type="button"
                (click)="toggleNotifications($event)"
                [attr.aria-expanded]="notifOpen()"
                aria-label="Notifications"
              >
                <app-icon name="bell" [size]="20" />
                @if (session.unread() > 0) {
                  <span class="bell-badge">{{ session.unread() > 9 ? '9+' : session.unread() }}</span>
                }
              </button>

              @if (notifOpen()) {
                <div class="topbar-pop notif-pop" (click)="$event.stopPropagation()">
                  <div class="pop-head">
                    <div>
                      <strong>Notifications</strong>
                      <span>{{ session.unread() }} unread</span>
                    </div>
                    @if (session.unread() > 0) {
                      <button type="button" class="link-btn" (click)="markAllRead()">Mark all read</button>
                    }
                  </div>
                  @if (notifLoading()) {
                    <app-loading label="Loading notifications…" />
                  } @else if (!notifications().length) {
                    <div class="pop-empty">You are all caught up.</div>
                  } @else {
                    <div class="notif-list">
                      @for (n of notifications().slice(0, 6); track n.id) {
                        <button type="button" class="notif-item" [class.notif-unread]="!n.is_read" (click)="openNotification(n)">
                          <span class="notif-dot"></span>
                          <span class="notif-copy">
                            <strong>{{ n.title }}</strong>
                            <span>{{ n.body }}</span>
                            <em>{{ n.created_at | ago }}</em>
                          </span>
                        </button>
                      }
                    </div>
                  }
                  <a class="pop-foot" routerLink="/notifications" (click)="notifOpen.set(false)">View all notifications</a>
                </div>
              }
            </div>

            <div class="pop-anchor">
              <button class="account-btn" type="button" (click)="toggleAccount($event)" [attr.aria-expanded]="accountOpen()">
                <app-avatar [name]="session.user()?.name || ''" [size]="32" />
                <span class="account-name">{{ session.user()?.name }}</span>
                <app-icon name="chevronDown" [size]="15" />
              </button>
              @if (accountOpen()) {
                <div class="topbar-pop account-pop" (click)="$event.stopPropagation()">
                  <div class="account-summary">
                    <app-avatar [name]="session.user()?.name || ''" [size]="40" />
                    <div>
                      <strong>{{ session.user()?.name }}</strong>
                      <span>{{ role() }} · {{ session.user()?.employeeId }}</span>
                    </div>
                  </div>
                  <a routerLink="/profile" (click)="accountOpen.set(false)">
                    <app-icon name="user" [size]="17" /> My profile
                  </a>
                  <a routerLink="/notifications" (click)="accountOpen.set(false)">
                    <app-icon name="bell" [size]="17" /> Notifications
                  </a>
                  <button type="button" class="account-logout" (click)="logout()">
                    <app-icon name="logout" [size]="17" /> Sign out
                  </button>
                </div>
              }
            </div>
          </div>
        </header>

        <main class="content">
          <router-outlet />
        </main>

        <footer class="app-foot">
          <span>© {{ year }} {{ session.company() }}</span>
          <span class="foot-sep" aria-hidden="true"></span>
          <span>Employee Leave Management System</span>
        </footer>
      </div>
    </div>
  `,
})
export class Shell {
  readonly session = inject(Session);
  private api = inject(Api);
  private router = inject(Router);

  readonly year = new Date().getFullYear();
  navOpen = signal(false);
  notifOpen = signal(false);
  accountOpen = signal(false);
  notifLoading = signal(false);
  notifications = signal<Notification[]>([]);
  currentUrl = signal(this.router.url);

  role = computed(() => roleLabel(this.session.role()));
  pageTitle = computed(() => this.titleFor(this.currentUrl()));

  groups = computed<NavGroup[]>(() => {
    const user = this.session.user();
    if (!user) return [];
    if (user.role === 'employee') {
      return [
        {
          label: 'Workspace',
          items: [
            { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
            { path: '/apply', label: 'Apply for leave', icon: 'plus' },
            { path: '/requests', label: 'My requests', icon: 'file' },
          ],
        },
        {
          label: 'Schedule',
          items: [
            { path: '/calendar', label: 'Leave calendar', icon: 'calendar' },
            { path: '/payslips', label: 'Payslips', icon: 'wallet' },
          ],
        },
        {
          label: 'Account',
          items: [
            { path: '/notifications', label: 'Notifications', icon: 'bell' },
            { path: '/profile', label: 'My profile', icon: 'user' },
          ],
        },
      ];
    }

    return [
      {
        label: 'Overview',
        items: [
          { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
          { path: '/calendar', label: 'Company calendar', icon: 'calendar' },
        ],
      },
      {
        label: 'People',
        items: [
          { path: '/admin/employees', label: 'Employees', icon: 'users' },
          { path: '/admin/leave-types', label: 'Leave types', icon: 'briefcase' },
          { path: '/admin/holidays', label: 'Holidays', icon: 'sun' },
        ],
      },
      {
        label: 'Operations',
        items: [
          { path: '/approvals', label: 'Approvals', icon: 'checkCircle', badge: true },
          { path: '/reports', label: 'Reports', icon: 'chart' },
          { path: '/payroll', label: 'Payroll', icon: 'wallet' },
        ],
      },
      {
        label: 'System',
        items: [
          { path: '/admin/announcements', label: 'Announcements', icon: 'info' },
          { path: '/admin/audit', label: 'Audit log', icon: 'shield' },
          { path: '/admin/security', label: 'Security', icon: 'shield' },
          { path: '/admin/settings', label: 'Settings', icon: 'settings' },
        ],
      },
      {
        label: 'Account',
        items: [
          { path: '/notifications', label: 'Notifications', icon: 'bell' },
          { path: '/profile', label: 'My profile', icon: 'user' },
        ],
      },
    ];
  });

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        this.currentUrl.set(event.urlAfterRedirects);
        this.navOpen.set(false);
        this.notifOpen.set(false);
        this.accountOpen.set(false);
        void this.session.refresh();
      });

    /* Auto-refresh badge counts and notifications every minute. */
    interval(60_000)
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.session.refresh());
  }

  @HostListener('document:click')
  closePops(): void {
    this.notifOpen.set(false);
    this.accountOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    this.closePops();
    this.navOpen.set(false);
  }

  isActive(path: string): boolean {
    const url = this.currentUrl().split('?')[0];
    if (url === path) return true;
    return path !== '/dashboard' && url.startsWith(`${path}/`);
  }

  private titleFor(url: string): string {
    const path = url.split('?')[0];
    if (/^\/requests\/\d+\/form$/.test(path)) return 'Leave application form';
    if (/^\/requests\/\d+$/.test(path)) return 'Leave request';
    if (/^\/payroll\/\d+$/.test(path)) return 'Payroll run';
    if (/^\/payslips\/\d+$/.test(path)) return 'Payslip';
    return PAGE_TITLES[path] ?? 'ELMS';
  }

  toggleNotifications(event: Event): void {
    event.stopPropagation();
    this.accountOpen.set(false);
    const next = !this.notifOpen();
    this.notifOpen.set(next);
    if (next) void this.loadNotifications();
  }

  toggleAccount(event: Event): void {
    event.stopPropagation();
    this.notifOpen.set(false);
    this.accountOpen.update((value) => !value);
  }

  private async loadNotifications(): Promise<void> {
    this.notifLoading.set(true);
    try {
      const data = await this.api.get<{ items: Notification[]; unread: number }>('/me/notifications');
      this.notifications.set(data.items);
      this.session.unread.set(data.unread);
    } catch {
      this.notifications.set([]);
    } finally {
      this.notifLoading.set(false);
    }
  }

  async markAllRead(): Promise<void> {
    try {
      const data = await this.api.post<{ unread: number }>('/me/notifications/read', { all: true });
      this.notifications.update((items) => items.map((n) => ({ ...n, is_read: 1 })));
      this.session.unread.set(data.unread);
    } catch {
      /* Ignore; the next refresh will correct the count. */
    }
  }

  async openNotification(notification: Notification): Promise<void> {
    if (!notification.is_read) {
      try {
        await this.api.post('/me/notifications/read', { id: notification.id });
        this.notifications.update((items) =>
          items.map((n) => (n.id === notification.id ? { ...n, is_read: 1 } : n)),
        );
        this.session.unread.update((value) => Math.max(0, value - 1));
      } catch {
        /* Continue to the destination even if marking read failed. */
      }
    }
    this.notifOpen.set(false);
    void this.router.navigateByUrl(notification.link || '/notifications');
  }

  async logout(): Promise<void> {
    this.accountOpen.set(false);
    await this.session.logout();
  }
}
