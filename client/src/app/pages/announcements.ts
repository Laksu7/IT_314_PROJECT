import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError } from '../core/api.service';
import { Announcement } from '../core/models';
import { todayISO } from '../core/format';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

@Component({
  selector: 'app-announcements',
  standalone: true,
  imports: [FormsModule, ...UI],
  template: `
    <app-page-head title="Announcements" sub="Share company updates with every active employee.">
      <button type="button" class="btn btn-primary" (click)="openCompose()"><app-icon name="plus" [size]="17" /> New announcement</button>
    </app-page-head>

    @if (loading()) {
      <app-loading label="Loading announcements…" />
    } @else if (!items().length) {
      <div class="card card-pad">
        <app-empty icon="info" title="No announcements" message="Publish an update to share it with employees.">
          <button type="button" class="btn btn-primary btn-sm" (click)="openCompose()">Create announcement</button>
        </app-empty>
      </div>
    } @else {
      <div class="announcement-admin-list">
        @for (item of items(); track item.id) {
          <article class="card announcement-admin-card">
            <div class="announcement-admin-head">
              <div>
                <span class="eyebrow">{{ item.published_at | fdate }}</span>
                <h2>{{ item.title }}</h2>
              </div>
              <button type="button" class="icon-btn danger-text" (click)="deleteTarget.set(item)" aria-label="Delete announcement">
                <app-icon name="trash" [size]="17" />
              </button>
            </div>
            @if (item.body) { <p class="announcement-body">{{ item.body }}</p> }
            <span class="announcement-foot">Created {{ item.created_at | fstamp }}</span>
          </article>
        }
      </div>
    }

    <app-modal [open]="composeOpen()" title="New announcement" subtitle="Sent to all active employees and shown on their dashboards." size="md" (closed)="closeCompose()">
      @if (formError()) {
        <div class="notice notice-danger"><app-icon name="alertCircle" [size]="18" /><p>{{ formError() }}</p></div>
      }
      <form class="form-grid" (ngSubmit)="publish()">
        <label class="field field-wide">
          <span class="field-label">Title</span>
          <input type="text" name="title" [(ngModel)]="form.title" maxlength="120" placeholder="e.g. Holiday schedule update" required />
        </label>
        <label class="field field-wide">
          <span class="field-label">Message</span>
          <textarea name="body" rows="6" [(ngModel)]="form.body" maxlength="2000" placeholder="Write the announcement here."></textarea>
          <span class="field-hint">{{ form.body.length }}/2000 characters</span>
        </label>
        <label class="field field-wide">
          <span class="field-label">Display date</span>
          <input type="date" name="publishedAt" [(ngModel)]="form.published_at" required />
          <span class="field-hint">Shown alongside the announcement. It is delivered immediately.</span>
        </label>
      </form>
      <div modalFooter class="modal-actions">
        <button type="button" class="btn btn-outline" (click)="closeCompose()">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="publish()">
          @if (busy()) { <span class="btn-spinner"></span> }
          Publish announcement
        </button>
      </div>
    </app-modal>

    <app-confirm
      [open]="!!deleteTarget()"
      title="Delete announcement"
      [message]="'Remove “' + (deleteTarget()?.title || 'this announcement') + '”? This cannot be undone.'"
      confirmLabel="Delete announcement"
      tone="danger"
      [busy]="deleteBusy()"
      (confirmed)="remove()"
      (closed)="deleteTarget.set(null)"
    />
  `,
})
export class AnnouncementsPage implements OnInit {
  private api = inject(Api);
  private toast = inject(Toast);

  items = signal<Announcement[]>([]);
  loading = signal(true);
  composeOpen = signal(false);
  busy = signal(false);
  formError = signal('');
  form = { title: '', body: '', published_at: todayISO() };
  deleteTarget = signal<Announcement | null>(null);
  deleteBusy = signal(false);

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const data = await this.api.get<{ items: Announcement[] }>('/admin/announcements');
      this.items.set(data.items);
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Announcements could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  openCompose(): void {
    this.form = { title: '', body: '', published_at: todayISO() };
    this.formError.set('');
    this.composeOpen.set(true);
  }

  closeCompose(): void {
    if (!this.busy()) this.composeOpen.set(false);
  }

  async publish(): Promise<void> {
    if (this.busy()) return;
    if (!this.form.title.trim()) {
      this.formError.set('Enter a title for the announcement.');
      return;
    }
    this.busy.set(true);
    this.formError.set('');
    try {
      await this.api.post('/admin/announcements', {
        title: this.form.title.trim(),
        body: this.form.body.trim(),
        published_at: this.form.published_at,
      });
      this.toast.success('Announcement published.');
      this.composeOpen.set(false);
      await this.load();
    } catch (err) {
      this.formError.set(err instanceof ApiError ? err.message : 'The announcement could not be published.');
    } finally {
      this.busy.set(false);
    }
  }

  async remove(): Promise<void> {
    const item = this.deleteTarget();
    if (!item || this.deleteBusy()) return;
    this.deleteBusy.set(true);
    try {
      await this.api.delete(`/admin/announcements/${item.id}`);
      this.toast.success('Announcement deleted.');
      this.deleteTarget.set(null);
      await this.load();
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The announcement could not be deleted.');
    } finally {
      this.deleteBusy.set(false);
    }
  }
}
