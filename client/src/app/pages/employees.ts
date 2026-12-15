import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import {
  AccountStatus,
  AdminMeta,
  EmployeeDetail,
  Role,
  User,
} from '../core/models';
import { roleLabel } from '../core/format';
import { downloadCsv, todayStamp } from '../core/download';
import { Toast } from '../core/toast.service';
import { UI } from '../shared/ui';

interface EmployeeForm {
  name: string;
  email: string;
  username: string;
  role: Role;
  position: string;
  department: string;
  gender: string;
  hire_date: string;
  monthly_salary: number;
  status: AccountStatus;
  password: string;
}

interface CreditRow {
  leave_type_id: string;
  name: string;
  color: string;
  entitled_days: number;
  default_days: number;
  used: number;
  pending: number;
}

function blankForm(): EmployeeForm {
  return {
    name: '',
    email: '',
    username: '',
    role: 'employee',
    position: '',
    department: '',
    gender: '',
    hire_date: '',
    monthly_salary: 0,
    status: 'active',
    password: '',
  };
}

@Component({
  selector: 'app-employees',
  standalone: true,
  imports: [FormsModule, ...UI],
  template: `
    <app-page-head title="Employees" sub="Manage people, account status and leave entitlements.">
      <button type="button" class="btn btn-outline" (click)="exportCsv()"><app-icon name="download" [size]="17" /> Export CSV</button>
      <button type="button" class="btn btn-primary" (click)="openAdd()"><app-icon name="plus" [size]="17" /> Add employee</button>
    </app-page-head>

    <div class="filter-bar card">
      <label class="search-field">
        <app-icon name="search" [size]="17" />
        <input type="text" placeholder="Search name, email, username or employee no." [ngModel]="search()" (ngModelChange)="onSearch($event)" name="employeeSearch" />
      </label>
      <label class="field field-inline">
        <span class="field-label">Department</span>
        <select [ngModel]="department()" (ngModelChange)="setFilter('department', $event)" name="filterDepartment">
          <option value="">All departments</option>
          @for (dept of meta()?.departments ?? []; track dept.id) { <option [value]="dept.name">{{ dept.name }}</option> }
        </select>
      </label>
      <label class="field field-inline">
        <span class="field-label">Role</span>
        <select [ngModel]="role()" (ngModelChange)="setFilter('role', $event)" name="filterRole">
          <option value="">All roles</option>
          <option value="employee">Employee</option>
          <option value="admin">Administrator</option>
        </select>
      </label>
      <label class="field field-inline">
        <span class="field-label">Status</span>
        <select [ngModel]="status()" (ngModelChange)="setFilter('status', $event)" name="filterStatus">
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </label>
    </div>

    <div class="card">
      @if (loading() && !items().length) {
        <app-loading label="Loading employees…" />
      } @else if (!items().length) {
        <app-empty icon="users" title="No employees found" message="Try different filters or add a new employee.">
          <button type="button" class="btn btn-primary btn-sm" (click)="openAdd()">Add employee</button>
        </app-empty>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Role</th>
                <th>Department</th>
                <th>Monthly salary</th>
                <th>Status</th>
                <th class="th-actions">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (user of items(); track user.id) {
                <tr>
                  <td data-label="Employee">
                    <span class="person-cell">
                      <app-avatar [name]="user.name" [size]="32" />
                      <span>
                        <button type="button" class="link-name" (click)="openView(user)">{{ user.name }}</button>
                        <span class="table-sub">{{ user.employeeId }} · {{ user.email }}</span>
                      </span>
                    </span>
                  </td>
                  <td data-label="Role"><app-role [role]="user.role" />@if (user.position) {<span class="table-sub">{{ user.position }}</span>}</td>
                  <td data-label="Department">{{ user.department || 'Unassigned' }}</td>
                  <td data-label="Monthly salary">{{ user.monthlySalary | money }}</td>
                  <td data-label="Status"><app-status [status]="user.status" /></td>
                  <td data-label="Actions" class="td-actions">
                    <button type="button" class="btn btn-ghost btn-sm" (click)="openView(user)">View</button>
                    <button type="button" class="btn btn-ghost btn-sm" (click)="openEdit(user)">Edit</button>
                    <button type="button" class="btn btn-ghost btn-sm" (click)="openCredits(user)">Credits</button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="table-foot">{{ items().length }} {{ items().length === 1 ? 'employee' : 'employees' }} shown</div>
      }
    </div>

    <!-- Add / edit employee -->
    <app-modal
      [open]="formOpen()"
      [title]="editingId() ? 'Edit employee' : 'Add employee'"
      [subtitle]="editingId() ? 'Update account details, reporting line or status.' : 'Create an account and set the initial employment details.'"
      size="lg"
      (closed)="closeForm()"
    >
      @if (formError()) {
        <div class="notice notice-danger"><app-icon name="alertCircle" [size]="18" /><p>{{ formError() }}</p></div>
      }
      <form class="form-grid" (ngSubmit)="saveEmployee()">
        <label class="field">
          <span class="field-label">Full name</span>
          <input type="text" name="name" [(ngModel)]="form.name" maxlength="80" required />
        </label>
        <label class="field">
          <span class="field-label">Employee number</span>
          <input type="text" [value]="editingId() ? editingEmployeeNo() : 'Generated automatically'" disabled />
        </label>
        <label class="field">
          <span class="field-label">Email address</span>
          <input type="email" name="email" [(ngModel)]="form.email" maxlength="120" [disabled]="!!editingId()" required />
          @if (editingId()) {
            <span class="field-hint">Email addresses are managed by the employee's Supabase account.</span>
          }
        </label>
        <label class="field">
          <span class="field-label">Username</span>
          <input type="text" name="username" [(ngModel)]="form.username" maxlength="40" required />
        </label>
        <label class="field">
          <span class="field-label">Role</span>
          <select name="role" [(ngModel)]="form.role">
            <option value="employee">Employee</option>
            <option value="admin">Administrator</option>
          </select>
        </label>
        <label class="field">
          <span class="field-label">Position</span>
          <input type="text" name="position" [(ngModel)]="form.position" maxlength="80" placeholder="e.g. Software Engineer" />
        </label>
        <label class="field">
          <span class="field-label">Department</span>
          <input type="text" name="department" [(ngModel)]="form.department" list="department-options" maxlength="80" placeholder="Choose or type a department" />
          <datalist id="department-options">
            @for (dept of meta()?.departments ?? []; track dept.id) { <option [value]="dept.name"></option> }
          </datalist>
        </label>
        <label class="field">
          <span class="field-label">Gender</span>
          <select name="gender" [(ngModel)]="form.gender">
            <option value="">Prefer not to say</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
        <label class="field">
          <span class="field-label">Hire date</span>
          <input type="date" name="hire_date" [(ngModel)]="form.hire_date" />
        </label>
        <label class="field">
          <span class="field-label">Monthly salary</span>
          <input type="number" name="monthly_salary" [(ngModel)]="form.monthly_salary" min="0" step="1000" />
          <span class="field-hint">Used only for payslip calculations.</span>
        </label>
        <label class="field">
          <span class="field-label">Account status</span>
          <select name="status" [(ngModel)]="form.status">
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <label class="field field-wide">
          <span class="field-label">{{ editingId() ? 'Password reset (optional)' : 'Initial password' }}</span>
          <input type="password" name="password" [(ngModel)]="form.password" autocomplete="new-password" [required]="!editingId()" minlength="8" />
          <span class="field-hint">
            @if (editingId()) {
              Type <strong>RESET</strong> to email this employee a secure password reset link. Administrators never see or set another user's password.
            } @else {
              At least 8 characters. Share it securely with the employee; they must verify their email before signing in.
            }
          </span>
        </label>
      </form>
      <div modalFooter class="modal-actions">
        <button type="button" class="btn btn-outline" (click)="closeForm()">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="formBusy()" (click)="saveEmployee()">
          @if (formBusy()) { <span class="btn-spinner"></span> }
          {{ editingId() ? 'Save changes' : 'Create employee' }}
        </button>
      </div>
    </app-modal>

    <!-- Employee detail -->
    <app-modal [open]="viewOpen()" title="Employee details" [subtitle]="viewData()?.user?.name || ''" size="lg" (closed)="viewOpen.set(false)">
      @if (viewLoading()) {
        <app-loading label="Loading employee details…" />
      } @else if (viewData(); as d) {
        <div class="employee-profile-head">
          <app-avatar [name]="d.user.name" [size]="56" />
          <div>
            <h3>{{ d.user.name }}</h3>
            <p>{{ d.user.position || 'Employee' }} · {{ d.user.department || 'Unassigned' }}</p>
            <span class="table-sub">{{ d.user.employeeId }} · {{ d.user.email }}</span>
          </div>
          <app-status [status]="d.user.status" />
        </div>
        <div class="detail-grid compact-detail-grid">
          <div class="detail-item"><span>Role</span><strong>{{ roleLabel(d.user.role) }}</strong></div>
          <div class="detail-item"><span>Hire date</span><strong>{{ d.user.hireDate ? (d.user.hireDate | fdate) : '—' }}</strong></div>
          <div class="detail-item"><span>Gender</span><strong>{{ d.user.gender ? (d.user.gender === 'female' ? 'Female' : 'Male') : 'Not specified' }}</strong></div>
          <div class="detail-item"><span>Username</span><strong>{{ d.user.username }}</strong></div>
          <div class="detail-item"><span>Monthly salary</span><strong>{{ d.user.monthlySalary | money }}</strong></div>
        </div>
        <h3 class="modal-section-title">Leave credits · {{ d.year }}</h3>
        <div class="table-wrap">
          <table class="data-table compact-table">
            <thead><tr><th>Leave type</th><th>Entitled</th><th>Used</th><th>Pending</th><th>Available</th></tr></thead>
            <tbody>
              @for (balance of d.balances; track balance.id) {
                <tr>
                  <td><span class="table-primary"><i class="type-dot" [style.background]="balance.color"></i>{{ balance.name }}</span></td>
                  <td>{{ balance.entitled }}</td><td>{{ balance.used }}</td><td>{{ balance.pending }}</td><td><strong>{{ balance.available }}</strong></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <h3 class="modal-section-title">Recent requests</h3>
        @if (!d.recent.length) {
          <p class="muted">No leave requests yet.</p>
        } @else {
          <div class="simple-list">
            @for (request of d.recent; track request.id) {
              <div class="simple-row">
                <span class="simple-main"><strong>{{ request.type_name }}</strong><span>{{ request.start_date | frange: request.end_date }} · {{ request.working_days | days }}</span></span>
                <app-status [status]="request.status" />
              </div>
            }
          </div>
        }
      }
      <div modalFooter class="modal-actions">
        <button type="button" class="btn btn-outline" (click)="viewOpen.set(false)">Close</button>
        @if (viewData()?.user; as user) {
          <button type="button" class="btn btn-outline" (click)="editFromView(user)">Edit employee</button>
          <button type="button" class="btn btn-primary" (click)="creditsFromView(user)">Manage credits</button>
        }
      </div>
    </app-modal>

    <!-- Entitlements -->
    <app-modal [open]="creditsOpen()" title="Manage leave credits" [subtitle]="creditsTarget()?.name || ''" size="lg" (closed)="creditsOpen.set(false)">
      @if (creditsLoading()) {
        <app-loading label="Loading entitlements…" />
      } @else if (creditsTarget(); as user) {
        <div class="credits-head">
          <div>
            <p class="muted">Set each employee's yearly entitlement. Zero is allowed; used and pending days are calculated from requests.</p>
          </div>
          <label class="field field-inline">
            <span class="field-label">Year</span>
            <select [ngModel]="creditsYear()" (ngModelChange)="changeCreditsYear($event)" name="creditsYear">
              @for (year of yearOptions; track year) { <option [ngValue]="year">{{ year }}</option> }
            </select>
          </label>
        </div>
        <div class="table-wrap">
          <table class="data-table compact-table">
            <thead><tr><th>Leave type</th><th>Year</th><th>Used</th><th>Pending</th><th>Entitled days</th></tr></thead>
            <tbody>
              @for (credit of creditRows(); track credit.leave_type_id) {
                <tr>
                  <td><span class="table-primary"><i class="type-dot" [style.background]="credit.color"></i>{{ credit.name }}</span><span class="table-sub">Default {{ credit.default_days }} days</span></td>
                  <td>{{ creditsYear() }}</td>
                  <td>{{ credit.used }}</td>
                  <td>{{ credit.pending }}</td>
                  <td>
                    <input
                      class="credit-input"
                      type="number"
                      min="0"
                      max="365"
                      step="0.5"
                      [ngModel]="credit.entitled_days"
                      (ngModelChange)="setEntitlement(credit.leave_type_id, $event)"
                      [name]="'entitlement-' + credit.leave_type_id"
                    />
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
      <div modalFooter class="modal-actions">
        <button type="button" class="btn btn-outline" (click)="creditsOpen.set(false)">Cancel</button>
        <button type="button" class="btn btn-primary" [disabled]="creditsSaving() || creditsLoading()" (click)="saveCredits()">
          @if (creditsSaving()) { <span class="btn-spinner"></span> }
          Save entitlements
        </button>
      </div>
    </app-modal>
  `,
})
export class Employees implements OnInit {
  readonly session = inject(Session);
  private api = inject(Api);
  private toast = inject(Toast);

  readonly yearOptions = [new Date().getFullYear() + 1, new Date().getFullYear(), new Date().getFullYear() - 1, new Date().getFullYear() - 2];
  items = signal<User[]>([]);
  meta = signal<AdminMeta | null>(null);
  loading = signal(false);
  search = signal('');
  department = signal('');
  role = signal('');
  status = signal('');
  private searchTimer: number | null = null;

  formOpen = signal(false);
  formBusy = signal(false);
  formError = signal('');
  editingId = signal<string | null>(null);
  editingEmployeeNo = signal('');
  form: EmployeeForm = blankForm();

  viewOpen = signal(false);
  viewLoading = signal(false);
  viewData = signal<EmployeeDetail | null>(null);

  creditsOpen = signal(false);
  creditsLoading = signal(false);
  creditsSaving = signal(false);
  creditsTarget = signal<User | null>(null);
  creditsYear = signal(new Date().getFullYear());
  creditRows = signal<CreditRow[]>([]);

  async ngOnInit(): Promise<void> {
    await this.loadMeta();
    await this.load();
  }

  private async loadMeta(): Promise<void> {
    try {
      this.meta.set(await this.api.get<AdminMeta>('/admin/meta'));
    } catch {
      /* Meta is needed for filter options and manager choices. */
    }
  }

  exportCsv(): void {
    downloadCsv(
      `employees-${todayStamp()}`,
      ['Employee No.', 'Name', 'Email', 'Username', 'Role', 'Position', 'Department', 'Gender', 'Hire Date', 'Monthly Salary', 'Status'],
      this.items().map((user) => [
        user.employeeId, user.name, user.email, user.username, roleLabel(user.role),
        user.position || '', user.department || '', user.gender || '', user.hireDate || '',
        user.monthlySalary || 0, user.status,
      ]),
    );
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const data = await this.api.get<{ items: User[] }>('/admin/employees', {
        q: this.search(),
        department: this.department(),
        role: this.role(),
        status: this.status(),
      });
      this.items.set(data.items);
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Employees could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  onSearch(value: string): void {
    this.search.set(value);
    if (this.searchTimer) window.clearTimeout(this.searchTimer);
    this.searchTimer = window.setTimeout(() => void this.load(), 280);
  }

  setFilter(kind: 'department' | 'role' | 'status', value: string): void {
    if (kind === 'department') this.department.set(value);
    if (kind === 'role') this.role.set(value);
    if (kind === 'status') this.status.set(value);
    void this.load();
  }

  roleLabel(role: string): string {
    return roleLabel(role);
  }

  openAdd(): void {
    this.editingId.set(null);
    this.editingEmployeeNo.set('');
    this.form = blankForm();
    this.formError.set('');
    this.formOpen.set(true);
  }

  openEdit(user: User): void {
    this.editingId.set(user.id);
    this.editingEmployeeNo.set(user.employeeId);
    this.form = {
      name: user.name,
      email: user.email,
      username: user.username,
      role: user.role,
      position: user.position || '',
      department: user.department || '',
      gender: user.gender || '',
      hire_date: user.hireDate || '',
      monthly_salary: Number(user.monthlySalary) || 0,
      status: user.status,
      password: '',
    };
    this.formError.set('');
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (!this.formBusy()) this.formOpen.set(false);
  }

  async saveEmployee(): Promise<void> {
    if (this.formBusy()) return;
    const form = this.form;
    if (!form.name.trim() || !form.email.trim() || !form.username.trim()) {
      this.formError.set('Name, email address and username are required.');
      return;
    }
    if (!this.editingId() && form.password.length < 8) {
      this.formError.set('Set an initial password of at least 8 characters.');
      return;
    }
    this.formBusy.set(true);
    this.formError.set('');
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        email: form.email.trim(),
        username: form.username.trim(),
        role: form.role,
        position: form.position.trim(),
        department: form.department.trim(),
        gender: form.gender || null,
        hire_date: form.hire_date || null,
        monthly_salary: Number(form.monthly_salary) || 0,
        status: form.status,
      };
      if (form.password) payload['password'] = form.password;
      const editing = this.editingId();
      if (editing) {
        await this.api.put(`/admin/employees/${editing}`, payload);
        this.toast.success('Employee details updated.');
      } else {
        await this.api.post('/admin/employees', payload);
        this.toast.success('Employee account created.');
      }
      this.formOpen.set(false);
      await this.loadMeta();
      await this.load();
      await this.session.refresh();
    } catch (err) {
      this.formError.set(err instanceof ApiError ? err.message : 'The employee could not be saved.');
    } finally {
      this.formBusy.set(false);
    }
  }

  async openView(user: User): Promise<void> {
    this.viewOpen.set(true);
    this.viewLoading.set(true);
    this.viewData.set(null);
    try {
      this.viewData.set(await this.api.get<EmployeeDetail>(`/admin/employees/${user.id}`));
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Employee details could not be loaded.');
      this.viewOpen.set(false);
    } finally {
      this.viewLoading.set(false);
    }
  }

  editFromView(user: User): void {
    this.viewOpen.set(false);
    this.openEdit(user);
  }

  creditsFromView(user: User): void {
    this.viewOpen.set(false);
    this.openCredits(user);
  }

  async openCredits(user: User): Promise<void> {
    this.creditsTarget.set(user);
    this.creditsYear.set(new Date().getFullYear());
    this.creditsOpen.set(true);
    await this.loadCredits();
  }

  async changeCreditsYear(value: number): Promise<void> {
    this.creditsYear.set(Number(value));
    await this.loadCredits();
  }

  private async loadCredits(): Promise<void> {
    const user = this.creditsTarget();
    if (!user) return;
    this.creditsLoading.set(true);
    try {
      const data = await this.api.get<EmployeeDetail>(`/admin/employees/${user.id}`, { year: this.creditsYear() });
      this.creditRows.set(
        data.balances.map((balance) => ({
          leave_type_id: balance.id,
          name: balance.name,
          color: balance.color,
          entitled_days: balance.entitled,
          default_days: balance.defaultDays,
          used: balance.used,
          pending: balance.pending,
        })),
      );
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Leave entitlements could not be loaded.');
    } finally {
      this.creditsLoading.set(false);
    }
  }

  setEntitlement(typeId: string, value: number | string): void {
    const days = Math.max(0, Number(value) || 0);
    this.creditRows.update((rows) =>
      rows.map((row) => (row.leave_type_id === typeId ? { ...row, entitled_days: days } : row)),
    );
  }

  async saveCredits(): Promise<void> {
    const user = this.creditsTarget();
    if (!user || this.creditsSaving()) return;
    this.creditsSaving.set(true);
    try {
      await this.api.put(`/admin/employees/${user.id}/entitlements`, {
        year: this.creditsYear(),
        items: this.creditRows().map((row) => ({
          leave_type_id: row.leave_type_id,
          entitled_days: row.entitled_days,
        })),
      });
      this.toast.success('Leave entitlements saved.');
      await this.loadCredits();
      await this.load();
    } catch (err) {
      this.toast.error(err instanceof ApiError ? err.message : 'Leave entitlements could not be saved.');
    } finally {
      this.creditsSaving.set(false);
    }
  }

}
