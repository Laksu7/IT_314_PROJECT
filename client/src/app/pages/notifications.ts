import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import { Announcement, Notification } from '../core/models';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [...UI],
  template: `
    <app-page-head title="Notifications" sub="Updates about your requests, approvals and company announcements.">
      @if (unreadCount() > 0) {
        <button type="button" class="btn btn-outline" [disabled]="busy()" (click)="markAllRead()">
          <app-icon name="check" [size]="17" /> Mark all as read
        </button>
      }
    </app-page-head>

    <div class="notifications-layout">
      <section class="card">
        <div class="card-head notifications-head">
          <div class="chip-row">
            <button type="button" class="chip" [class.chip-active]="filter() === 'all'" (click)="filter.set('all')">
              All <span class="chip-count">{{ items().length }}</span>
            </button>
            <button type="button" class="chip" [class.chip-active]="filter() === 'unread'" (click)="filter.set('unread')">
              Unread <span class="chip-count">{{ unreadCount() }}</span>
            </button>
          </div>
        </div>

        @if (loading()) {
          <app-loading label="Loading notifications…" />
        } @else if (!filtered().length) {
          <app-empty
            icon="bell"
            [title]="filter() === 'unread' ? 'No unread notifications' : 'No notifications yet'"
            [message]="filter() === 'unread' ? 'You are all caught up.' : 'Updates about your leave requests will appear here.'"
          />
        } @else {
          <div class="notification-feed">
            @for (item of filtered(); track item.id) {
              <button
                type="button"
                class="notification-item"
                [class.notification-unread]="!item.is_read"
                (click)="openNotification(item)"
              >
                <span class="notification-icon">
                  <app-icon [name]="iconFor(item)" [size]="19" />
                </span>
                <span class="notification-copy">
                  <span class="notification-top">
                    <strong>{{ item.title }}</strong>
                    <span>{{ item.created_at | ago }}</span>
                  </span>
                  @if (item.body) { <span class="notification-body">{{ item.body }}</span> }
                </span>
                @if (!item.is_read) { <span class="unread-dot" aria-label="Unread"></span> }
              </button>
            }
          </div>
        }
      </section>

      <aside class="notifications-side">
        <section class="card">
          <div class="card-head">
            <div><h2 class="card-title">Company announcements</h2><p class="card-sub">Notes from your administrator.</p></div>
          </div>
          @if (!announcements().length) {
            <div class="quiet-empty"><p>No announcements right now.</p></div>
          } @else {
            <div class="announcement-list">
              @for (item of announcements().slice(0, 4); track item.id) {
                <article class="announcement">
                  <span class="announcement-date">{{ item.published_at | fdate }}</span>
                  <strong>{{ item.title }}</strong>
                  <p>{{ item.body }}</p>
                </article>
              }
            </div>
          }
        </section>
      </aside>
    </div>
  `,
})
export class NotificationsPage implements OnInit {
  private api = inject(Api);
  private router = inject(Router);
  private session = inject(Session);
  private toast = inject(Toast);

  items = signal<Notification[]>([]);
  announcements = signal<Announcement[]>([]);
  loading = signal(true);
  busy = signal(false);
  filter = signal<'all' | 'unread'>('all');

  filtered = computed(() =>
    this.filter() === 'unread' ? this.items().filter((item) => !item.is_read) : this.items(),
  );
  unreadCount = computed(() => this.items().filter((item) => !item.is_read).length);

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const data = await this.api.get<{ items: Notification[]; unread: number }>('/me/notifications');
      this.items.set(data.items);
      this.session.unread.set(data.unread);
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Notifications could not be loaded.');
    } finally {
      this.loading.set(false);
    }
    try {
      const data = await this.api.get<{ items: Announcement[] }>('/announcements');
      this.announcements.set(data.items);
    } catch {
      /* Announcements are supplementary to the notification feed. */
    }
  }

  iconFor(item: Notification): string {
    if (item.title.toLowerCase().includes('payslip') || item.title.toLowerCase().includes('salary')) return 'wallet';
    if (item.title.toLowerCase().includes('announcement')) return 'info';
    if (item.title.toLowerCase().includes('approved')) return 'checkCircle';
    if (item.title.toLowerCase().includes('rejected') || item.title.toLowerCase().includes('cancel')) return 'alertCircle';
    return 'file';
  }

  async markAllRead(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const data = await this.api.post<{ unread: number }>('/me/notifications/read', { all: true });
      this.items.update((items) => items.map((item) => ({ ...item, is_read: 1 })));
      this.session.unread.set(data.unread);
      this.toast.success('All notifications marked as read.');
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Notifications could not be updated.');
    } finally {
      this.busy.set(false);
    }
  }

  async openNotification(item: Notification): Promise<void> {
    if (!item.is_read) {
      try {
        await this.api.post('/me/notifications/read', { id: item.id });
        this.items.update((items) => items.map((n) => (n.id === item.id ? { ...n, is_read: 1 } : n)));
        this.session.unread.update((count) => Math.max(0, count - 1));
      } catch {
        /* Navigation is still useful if the read receipt fails. */
      }
    }
    if (item.link) void this.router.navigateByUrl(item.link);
  }
}
