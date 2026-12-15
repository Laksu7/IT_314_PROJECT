import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError } from '../core/api.service';
import { LeaveType } from '../core/models';
import { downloadCsv } from '../core/download';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

interface TypeForm {
  name: string;
  color: string;
  default_days: number;
  paid: boolean;
  requires_document: boolean;
  advance_exempt: boolean;
  applies_to: 'all' | 'female' | 'male';
  active: boolean;
}

function blankType(): TypeForm {
  return {
    name: '',
    color: '#4f7a62',
    default_days: 0,
    paid: true,
    requires_document: false,
    advance_exempt: false,
    applies_to: 'all',
    active: true,
  };
}

@Component({
  selector: 'app-leave-types',
  standalone: true,
  imports: [FormsModule, ...UI],
  template: `
    <app-page-head title="Leave types" sub="Define the leave your organization offers and the rules attached to each type.">
      <button type="button" class="btn btn-outline" (click)="exportCsv()"><app-icon name="download" [size]="17" /> Export CSV</button>
      <input #importInput type="file" accept=".csv,text/csv" hidden (change)="onImport($event)" />
      <button type="button" class="btn btn-outline" [disabled]="importBusy()" (click)="importInput.click()">
        @if (importBusy()) { <span class="btn-spinner"></span> } @else { <app-icon name="upload" [size]="17" /> }
        Import CSV
      </button>
      <button type="button" class="btn btn-primary" (click)="openAdd()"><app-icon name="plus" [size]="17" /> Add leave type</button>
    </app-page-head>

    <div class="info-strip">
      <app-icon name="info" [size]="17" />
      <span>Default days apply to every eligible employee. Per-employee entitlements can be adjusted under Employees → Credits.</span>
    </div>

    <div class="card">
      @if (loading()) {
        <app-loading label="Loading leave types…" />
      } @else if (!items().length) {
        <app-empty icon="briefcase" title="No leave types yet" message="Add the leave types your organization offers.">
          <button type="button" class="btn btn-primary btn-sm" (click)="openAdd()">Add leave type</button>
        </app-empty>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Leave type</th>
                <th>Default days</th>
                <th>Rules</th>
                <th>Applies to</th>
                <th>Requests</th>
                <th>Status</th>
                <th class="th-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (type of items(); track type.id) {
                <tr>
                  <td data-label="Leave type">
                    <span class="table-primary"><i class="type-swatch" [style.background]="type.color"></i>{{ type.name }}</span>
                    <span class="table-sub">{{ type.color }}</span>
                  </td>
                  <td data-label="Default days"><strong>{{ type.default_days }}</strong> days / year</td>
                  <td data-label="Rules">
                    <span class="tag-row">
                      <span class="mini-tag">{{ type.paid ? 'Paid' : 'Unpaid' }}</span>
                      @if (type.requires_document) { <span class="mini-tag">Document required</span> }
                      @if (type.advance_exempt) { <span class="mini-tag">Short notice allowed</span> }
                      @if (!type.requires_document && !type.advance_exempt) { <span class="muted">Standard</span> }
                    </span>
                  </td>
                  <td data-label="Applies to">{{ appliesLabel(type.applies_to) }}</td>
                  <td data-label="Requests">{{ type.request_count || 0 }}</td>
                  <td data-label="Status"><app-status [status]="type.active ? 'active' : 'inactive'" /></td>
                  <td data-label="Actions" class="td-actions">
                    <button type="button" class="btn btn-ghost btn-sm" (click)="openEdit(type)">Edit</button>
                    <button type="button" class="btn btn-ghost btn-sm danger-text" (click)="deleteTarget.set(type)">Delete</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>

    <app-modal
      [open]="formOpen()"
      [title]="editingId() ? 'Edit leave type' : 'Add leave type'"
      subtitle="Rules here apply to new requests. Existing requests keep their original record."
      size="md"
      (closed)="closeForm()"
    >
      @if (formError()) {
        <div class="notice notice-danger"><app-icon name="alertCircle" [size]="18" /><p>{{ formError() }}</p></div>
      }
      <form class="form-grid" (ngSubmit)="save()">
        <label class="field field-wide">
          <span class="field-label">Leave type name</span>
          <input type="text" name="typeName" [(ngModel)]="form.name" maxlength="60" placeholder="e.g. Vacation Leave" required />
        </label>
        <label class="field">
          <span class="field-label">Default days per year</span>
          <input type="number" name="defaultDays" [(ngModel)]="form.default_days" min="0" max="365" step="0.5" />
          <span class="field-hint">Initial entitlement for eligible employees.</span>
        </label>
        <label class="field">
          <span class="field-label">Applies to</span>
          <select name="appliesTo" [(ngModel)]="form.applies_to">
            <option value="all">All employees</option>
            <option value="female">Female employees</option>
            <option value="male">Male employees</option>
          </select>
        </label>
        <label class="field">
          <span class="field-label">Calendar color</span>
          <span class="color-field">
            <input type="color" name="color" [(ngModel)]="form.color" />
            <span>{{ form.color }}</span>
          </span>
        </label>
        <div class="field field-wide">
          <span class="field-label">Rules</span>
          <div class="checkbox-grid">
            <label class="checkbox"><input type="checkbox" name="paid" [(ngModel)]="form.paid" /><span>Paid leave</span></label>
            <label class="checkbox"><input type="checkbox" name="requiresDocument" [(ngModel)]="form.requires_document" /><span>Supporting document required</span></label>
            <label class="checkbox"><input type="checkbox" name="advanceExempt" [(ngModel)]="form.advance_exempt" /><span>Allowed on short notice</span></label>
            <label class="checkbox"><input type="checkbox" name="active" [(ngModel)]="form.active" /><span>Available for new requests</span></label>
          </div>
          <span class="field-hint">Unpaid leave is deducted in payroll. Short-notice leave bypasses the minimum advance filing days.</span>
        </div>
      </form>
      <div modalFooter class="modal-actions">
        <button type="button" class="btn btn-outline" (click)="closeForm()">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="save()">
          @if (busy()) { <span class="btn-spinner"></span> }
          {{ editingId() ? 'Save changes' : 'Create leave type' }}
        </button>
      </div>
    </app-modal>

    <app-confirm
      [open]="!!deleteTarget()"
      title="Delete leave type"
      [message]="deleteMessage()"
      confirmLabel="Delete leave type"
      tone="danger"
      [busy]="deleteBusy()"
      (confirmed)="remove()"
      (closed)="deleteTarget.set(null)"
    />
  `,
})
export class LeaveTypes implements OnInit {
  private api = inject(Api);
  private toast = inject(Toast);

  items = signal<LeaveType[]>([]);
  loading = signal(true);
  formOpen = signal(false);
  editingId = signal<string | null>(null);
  busy = signal(false);
  formError = signal('');
  form: TypeForm = blankType();
  deleteTarget = signal<LeaveType | null>(null);
  deleteBusy = signal(false);
  importBusy = signal(false);

  deleteMessage = () => {
    const type = this.deleteTarget();
    return type
      ? `Delete ${type.name}? Leave types with existing requests or entitlements cannot be deleted — deactivate them instead.`
      : '';
  };

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const data = await this.api.get<{ items: LeaveType[] }>('/admin/leave-types');
      this.items.set(data.items);
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Leave types could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  openAdd(): void {
    this.editingId.set(null);
    this.form = blankType();
    this.formError.set('');
    this.formOpen.set(true);
  }

  openEdit(type: LeaveType): void {
    this.editingId.set(type.id);
    this.form = {
      name: type.name,
      color: type.color || '#4f7a62',
      default_days: type.default_days,
      paid: !!type.paid,
      requires_document: !!type.requires_document,
      advance_exempt: !!type.advance_exempt,
      applies_to: type.applies_to,
      active: !!type.active,
    };
    this.formError.set('');
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (!this.busy()) this.formOpen.set(false);
  }

  async save(): Promise<void> {
    if (this.busy()) return;
    if (!this.form.name.trim()) {
      this.formError.set('Enter a name for this leave type.');
      return;
    }
    this.busy.set(true);
    this.formError.set('');
    try {
      const payload = {
        name: this.form.name.trim(),
        color: this.form.color,
        default_days: Number(this.form.default_days) || 0,
        paid: this.form.paid,
        requires_document: this.form.requires_document,
        advance_exempt: this.form.advance_exempt,
        applies_to: this.form.applies_to,
        active: this.form.active,
      };
      const editing = this.editingId();
      if (editing) {
        await this.api.put(`/admin/leave-types/${editing}`, payload);
        this.toast.success('Leave type updated.');
      } else {
        await this.api.post('/admin/leave-types', payload);
        this.toast.success('Leave type created.');
      }
      this.formOpen.set(false);
      await this.load();
    } catch (err) {
      this.formError.set(err instanceof ApiError ? err.message : 'The leave type could not be saved.');
    } finally {
      this.busy.set(false);
    }
  }

  exportCsv(): void {
    downloadCsv(
      'leave-types',
      ['name', 'color', 'default_days', 'paid', 'requires_document', 'advance_exempt', 'applies_to', 'active'],
      this.items().map((type) => [
        type.name, type.color, type.default_days, type.paid ? 1 : 0,
        type.requires_document ? 1 : 0, type.advance_exempt ? 1 : 0, type.applies_to, type.active ? 1 : 0,
      ]),
    );
  }

  async onImport(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || this.importBusy()) return;
    if (file.size > 200 * 1024) {
      this.toast.error('The CSV file is too large (maximum 200 KB).');
      input.value = '';
      return;
    }
    this.importBusy.set(true);
    try {
      const csv = await file.text();
      const result = await this.api.post<{ created: number; updated: number; errors: string[] }>(
        '/admin/leave-types/import',
        { csv },
      );
      this.toast.success(`Import complete: ${result.created} added, ${result.updated} updated.`);
      if (result.errors.length) {
        this.toast.error(`${result.errors.length} row(s) were skipped. ${result.errors.slice(0, 3).join(' ')}`);
      }
      await this.load();
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The CSV file could not be imported.');
    } finally {
      this.importBusy.set(false);
      input.value = '';
    }
  }

  async remove(): Promise<void> {
    const type = this.deleteTarget();
    if (!type || this.deleteBusy()) return;
    this.deleteBusy.set(true);
    try {
      await this.api.delete(`/admin/leave-types/${type.id}`);
      this.toast.success('Leave type deleted.');
      this.deleteTarget.set(null);
      await this.load();
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'The leave type could not be deleted.');
    } finally {
      this.deleteBusy.set(false);
    }
  }

  appliesLabel(value: string): string {
    if (value === 'female') return 'Female employees';
    if (value === 'male') return 'Male employees';
    return 'All employees';
  }
}
