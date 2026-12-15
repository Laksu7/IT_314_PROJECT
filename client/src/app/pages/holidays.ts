import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError } from '../core/api.service';
import { Holiday } from '../core/models';
import { fmtWeekday, isWeekend } from '../core/format';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

@Component({
  selector: 'app-holidays',
  standalone: true,
  imports: [FormsModule, ...UI],
  template: `
    <app-page-head title="Holidays" sub="Company holidays are excluded automatically from leave day calculations.">
      <button type="button" class="btn btn-primary" (click)="openAdd()"><app-icon name="plus" [size]="17" /> Add holiday</button>
    </app-page-head>

    <div class="toolbar">
      <div class="year-switcher">
        <button type="button" class="icon-btn" (click)="shiftYear(-1)" aria-label="Previous year"><app-icon name="chevronLeft" [size]="17" /></button>
        <strong>{{ year() }}</strong>
        <button type="button" class="icon-btn" (click)="shiftYear(1)" aria-label="Next year"><app-icon name="chevronRight" [size]="17" /></button>
      </div>
      <span class="section-note">{{ items().length }} {{ items().length === 1 ? 'holiday' : 'holidays' }} recorded</span>
    </div>

    <div class="card">
      @if (loading()) {
        <app-loading label="Loading holidays…" />
      } @else if (!items().length) {
        <app-empty icon="sun" [title]="'No holidays for ' + year()" message="Add company holidays so they are not counted as leave days.">
          <button type="button" class="btn btn-primary btn-sm" (click)="openAdd()">Add holiday</button>
        </app-empty>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Date</th><th>Day</th><th>Holiday</th><th class="th-actions">Actions</th></tr></thead>
            <tbody>
              @for (holiday of items(); track holiday.id) {
                <tr>
                  <td data-label="Date"><span class="table-primary">{{ holiday.date | fdate }}</span></td>
                  <td data-label="Day">{{ weekday(holiday.date) }}</td>
                  <td data-label="Holiday">{{ holiday.name }}</td>
                  <td data-label="Actions" class="td-actions">
                    <button type="button" class="btn btn-ghost btn-sm" (click)="openEdit(holiday)">Edit</button>
                    <button type="button" class="btn btn-ghost btn-sm danger-text" (click)="deleteTarget.set(holiday)">Delete</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>

    <app-modal [open]="formOpen()" [title]="editingId() ? 'Edit holiday' : 'Add holiday'" [subtitle]="'Holiday calendar for ' + year()" size="sm" (closed)="closeForm()">
      @if (formError()) {
        <div class="notice notice-danger"><app-icon name="alertCircle" [size]="18" /><p>{{ formError() }}</p></div>
      }
      <form class="form-grid" (ngSubmit)="save()">
        <label class="field field-wide">
          <span class="field-label">Holiday date</span>
          <input type="date" name="holidayDate" [(ngModel)]="form.date" required />
          @if (form.date) { <span class="field-hint">{{ weekday(form.date) }}{{ weekendWarning() }}</span> }
        </label>
        <label class="field field-wide">
          <span class="field-label">Holiday name</span>
          <input type="text" name="holidayName" [(ngModel)]="form.name" maxlength="100" placeholder="e.g. Independence Day" required />
        </label>
      </form>
      <div modalFooter class="modal-actions">
        <button type="button" class="btn btn-outline" (click)="closeForm()">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="save()">
          @if (busy()) { <span class="btn-spinner"></span> }
          {{ editingId() ? 'Save changes' : 'Add holiday' }}
        </button>
      </div>
    </app-modal>

    <app-confirm
      [open]="!!deleteTarget()"
      title="Delete holiday"
      [message]="'Remove ' + (deleteTarget()?.name || 'this holiday') + ' from the company calendar?'"
      confirmLabel="Delete holiday"
      tone="danger"
      [busy]="deleteBusy()"
      (confirmed)="remove()"
      (closed)="deleteTarget.set(null)"
    />
  `,
})
export class Holidays implements OnInit {
  private api = inject(Api);
  private toast = inject(Toast);

  readonly today = new Date();
  year = signal(this.today.getFullYear());
  items = signal<Holiday[]>([]);
  loading = signal(true);
  formOpen = signal(false);
  editingId = signal<string | null>(null);
  form = { date: '', name: '' };
  busy = signal(false);
  formError = signal('');
  deleteTarget = signal<Holiday | null>(null);
  deleteBusy = signal(false);

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const data = await this.api.get<{ year: number; items: Holiday[] }>('/admin/holidays', { year: this.year() });
      this.items.set(data.items);
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Holidays could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  shiftYear(offset: number): void {
    this.year.update((value) => value + offset);
    void this.load();
  }

  openAdd(): void {
    this.editingId.set(null);
    this.form = { date: '', name: '' };
    this.formError.set('');
    this.formOpen.set(true);
  }

  openEdit(holiday: Holiday): void {
    this.editingId.set(holiday.id);
    this.form = { date: holiday.date, name: holiday.name };
    this.formError.set('');
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (!this.busy()) this.formOpen.set(false);
  }

  weekendWarning(): string {
    return this.form.date && isWeekend(this.form.date) ? ' · This is a weekend date.' : '';
  }

  async save(): Promise<void> {
    if (this.busy()) return;
    if (!this.form.date || !this.form.name.trim()) {
      this.formError.set('Choose a date and enter a holiday name.');
      return;
    }
    this.busy.set(true);
    this.formError.set('');
    try {
      const payload = { date: this.form.date, name: this.form.name.trim() };
      const editing = this.editingId();
      if (editing) {
        await this.api.put(`/admin/holidays/${editing}`, payload);
        this.toast.success('Holiday updated.');
      } else {
        await this.api.post('/admin/holidays', payload);
        this.toast.success('Holiday added.');
      }
      this.formOpen.set(false);
      if (Number(this.form.date.slice(0, 4)) !== this.year()) this.year.set(Number(this.form.date.slice(0, 4)));
      await this.load();
    } catch (err) {
      this.formError.set(err instanceof ApiError ? err.message : 'The holiday could not be saved.');
    } finally {
      this.busy.set(false);
    }
  }

  async remove(): Promise<void> {
    const holiday = this.deleteTarget();
    if (!holiday || this.deleteBusy()) return;
    this.deleteBusy.set(true);
    try {
      await this.api.delete(`/admin/holidays/${holiday.id}`);
      this.toast.success('Holiday removed.');
      this.deleteTarget.set(null);
      await this.load();
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The holiday could not be removed.');
    } finally {
      this.deleteBusy.set(false);
    }
  }

  weekday(date: string): string {
    return fmtWeekday(date);
  }
}
