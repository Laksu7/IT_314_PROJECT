import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, ApiError } from '../core/api.service';
import { Session } from '../core/session.service';
import { CalEvent, CalendarData } from '../core/models';
import { MONTHS, WEEKDAYS_ABBR, isWeekend, toISO, todayISO } from '../core/format';
import { UI } from '../shared/ui';

type CalendarScope = 'me' | 'team' | 'all';

interface DayCell {
  date: string;
  day: number;
  inMonth: boolean;
  weekend: boolean;
  today: boolean;
  holiday: string | null;
  conflict: { count: number; employees: string[] } | null;
  events: CalEvent[];
  hiddenEvents: number;
}

@Component({
  selector: 'app-calendar',
  standalone: true,
  imports: [RouterLink, ...UI],
  template: `
    <app-page-head
      title="Leave calendar"
      [sub]="scopeDescription()"
    >
      @if (session.canApply()) {
        <a class="btn btn-outline" routerLink="/apply">
          <app-icon name="plus" [size]="17" /> Apply for leave
        </a>
      }
    </app-page-head>

    @if (scopeOptions().length > 1) {
      <div class="toolbar calendar-toolbar">
        <div class="chip-row">
          @for (option of scopeOptions(); track option.value) {
            <button type="button" class="chip" [class.chip-active]="scope() === option.value" (click)="setScope(option.value)">
              {{ option.label }}
            </button>
          }
        </div>
        <span class="section-note">{{ data()?.events?.length || 0 }} leave {{ (data()?.events?.length || 0) === 1 ? 'entry' : 'entries' }} this month</span>
      </div>
    }

    <section class="card calendar-card">
      <div class="calendar-card-head">
        <div class="calendar-title">
          <h2>{{ monthLabel() }}</h2>
          <span>{{ summaryText() }}</span>
        </div>
        <div class="calendar-nav">
          <button type="button" class="btn btn-outline btn-sm" (click)="goToday()">Today</button>
          <button type="button" class="icon-btn" (click)="shiftMonth(-1)" aria-label="Previous month">
            <app-icon name="chevronLeft" [size]="18" />
          </button>
          <button type="button" class="icon-btn" (click)="shiftMonth(1)" aria-label="Next month">
            <app-icon name="chevronRight" [size]="18" />
          </button>
        </div>
      </div>

      @if (loading()) {
        <app-loading label="Loading the calendar…" />
      } @else if (error()) {
        <div class="calendar-error">
          <p>{{ error() }}</p>
          <button type="button" class="btn btn-outline btn-sm" (click)="load()">Try again</button>
        </div>
      } @else {
        <div class="calendar-scroll">
          <div class="calendar-grid">
            @for (name of weekdays; track name) {
              <div class="calendar-weekday">{{ name }}</div>
            }
            @for (cell of cells(); track cell.date) {
              <div
                [class]="
                  'calendar-day' +
                  (cell.inMonth ? '' : ' calendar-day-muted') +
                  (cell.weekend ? ' calendar-day-weekend' : '') +
                  (cell.today ? ' calendar-day-today' : '') +
                  (cell.holiday ? ' calendar-day-holiday' : '')
                "
              >
                <div class="calendar-day-head">
                  <span class="calendar-date">{{ cell.day }}</span>
                  @if (cell.today) { <span class="today-tag">Today</span> }
                  @if (cell.conflict; as conflict) {
                    <span class="day-conflict" [attr.title]="conflict.employees.join(', ')">
                      <app-icon name="alert" [size]="13" /> {{ conflict.count }}
                    </span>
                  }
                </div>
                @if (cell.holiday) {
                  <span class="holiday-chip">{{ cell.holiday }}</span>
                }
                @for (event of cell.events.slice(0, 3); track event.id) {
                  <a
                    class="cal-event"
                    [class.cal-event-pending]="event.status === 'pending'"
                    [routerLink]="['/requests', event.id]"
                    [style.border-left-color]="event.type_color"
                    [style.background]="event.status === 'pending' ? '#ffffff' : event.type_color + '16'"
                    [attr.title]="event.user_name + ' · ' + event.type_name + ' · ' + event.start_date + ' to ' + event.end_date + ' · ' + event.status"
                  >
                    @if (scope() === 'me') {
                      <span>{{ event.type_name }}</span>
                    } @else {
                      <span class="cal-event-name">{{ event.user_name }}</span>
                      <span class="cal-event-type">{{ event.type_name }}</span>
                    }
                  </a>
                }
                @if (cell.hiddenEvents > 0) {
                  <span class="cal-more">+{{ cell.hiddenEvents }} more</span>
                }
              </div>
            }
          </div>
        </div>

        <div class="calendar-legend">
          <span><i class="legend-swatch legend-approved"></i>Approved leave</span>
          <span><i class="legend-swatch legend-pending"></i>Pending leave</span>
          <span><i class="legend-swatch legend-holiday"></i>Company holiday</span>
          @if (scope() !== 'me') {
            <span><app-icon name="alert" [size]="14" /> More than one person away</span>
          }
        </div>
      }
    </section>

    @if (data(); as d) {
      @if (scope() !== 'me' && d.conflicts.length) {
        <div class="calendar-bottom">
          <section class="card">
            <div class="card-head">
              <div>
                <h2 class="card-title">Coverage conflicts</h2>
                <p class="card-sub">Dates with two or more approved team absences.</p>
              </div>
            </div>
            <div class="conflict-list">
              @for (conflict of d.conflicts.slice(0, 10); track conflict.date) {
                <div class="conflict-row">
                  <span><strong>{{ conflict.date | fdate }}</strong></span>
                  <span>{{ conflict.employees.join(', ') }}</span>
                </div>
              }
            </div>
            @if (d.conflicts.length > 10) {
              <p class="muted small">Showing 10 of {{ d.conflicts.length }} conflict dates.</p>
            }
          </section>

          <section class="card">
            <div class="card-head">
              <div><h2 class="card-title">Holidays this month</h2><p class="card-sub">Dates excluded from leave calculations.</p></div>
            </div>
            @if (!d.holidays.length) {
              <div class="quiet-empty"><p>No company holidays this month.</p></div>
            } @else {
              <div class="simple-list">
                @for (holiday of d.holidays; track holiday.date) {
                  <div class="simple-row">
                    <span class="date-tile"><strong>{{ holiday.date | fdate: 'short' }}</strong></span>
                    <span class="simple-main"><strong>{{ holiday.name }}</strong></span>
                  </div>
                }
              </div>
            }
          </section>
        </div>
      } @else if (d.holidays.length) {
        <section class="card">
          <div class="card-head">
            <div><h2 class="card-title">Holidays this month</h2><p class="card-sub">Dates excluded from leave calculations.</p></div>
          </div>
          <div class="holiday-list-row">
            @for (holiday of d.holidays; track holiday.date) {
              <div class="holiday-item"><strong>{{ holiday.date | fdate }}</strong><span>{{ holiday.name }}</span></div>
            }
          </div>
        </section>
      }
    }
  `,
})
export class CalendarPage implements OnInit {
  readonly session = inject(Session);
  private api = inject(Api);

  readonly weekdays = WEEKDAYS_ABBR;
  readonly today = new Date();
  year = signal(this.today.getFullYear());
  month = signal(this.today.getMonth() + 1);
  scope = signal<CalendarScope>(
    this.session.role() === 'employee' ? 'me' : 'all',
  );
  data = signal<CalendarData | null>(null);
  loading = signal(true);
  error = signal('');

  scopeOptions = computed<{ value: CalendarScope; label: string }[]>(() => {
    const role = this.session.role();
    if (role === 'admin') return [{ value: 'all', label: 'Company calendar' }];
    return [];
  });

  scopeDescription = computed(() => {
    if (this.scope() === 'me') return 'Your approved and pending leave, with company holidays.';
    if (this.scope() === 'team') return 'Your team’s approved and pending leave, with coverage conflicts highlighted.';
    return 'Approved and pending leave across the company.';
  });

  monthLabel = computed(() => `${MONTHS[this.month() - 1]} ${this.year()}`);
  summaryText = computed(() => {
    const events = this.data()?.events ?? [];
    const people = new Set(events.filter((event) => event.status === 'approved').map((event) => event.user_id)).size;
    if (!events.length) return 'No leave scheduled';
    return `${people} ${people === 1 ? 'person' : 'people'} with approved leave this month`;
  });

  cells = computed<DayCell[]>(() => {
    const year = this.year();
    const month = this.month();
    const first = new Date(year, month - 1, 1);
    const gridStart = new Date(first);
    gridStart.setDate(1 - first.getDay());
    const events = this.data()?.events ?? [];
    const holidayMap = new Map((this.data()?.holidays ?? []).map((h) => [h.date, h.name]));
    const conflictMap = new Map(
      (this.data()?.conflicts ?? []).map((c) => [String(c.date), { count: c.count, employees: c.employees }]),
    );
    const today = todayISO();
    const cells: DayCell[] = [];

    for (let i = 0; i < 42; i += 1) {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + i);
      const iso = toISO(date);
      const dayEvents = events
        .filter((event) => event.start_date <= iso && event.end_date >= iso)
        .sort((a, b) => (a.status === b.status ? a.user_name.localeCompare(b.user_name) : a.status === 'approved' ? -1 : 1));
      cells.push({
        date: iso,
        day: date.getDate(),
        inMonth: date.getMonth() === month - 1,
        weekend: isWeekend(iso),
        today: iso === today,
        holiday: holidayMap.get(iso) ?? null,
        conflict: conflictMap.get(iso) ?? null,
        events: dayEvents,
        hiddenEvents: Math.max(0, dayEvents.length - 3),
      });
    }
    return cells;
  });

  ngOnInit(): void {
    void this.load();
  }

  setScope(scope: CalendarScope): void {
    if (this.scope() === scope) return;
    this.scope.set(scope);
    void this.load();
  }

  shiftMonth(offset: number): void {
    const date = new Date(this.year(), this.month() - 1 + offset, 1);
    this.year.set(date.getFullYear());
    this.month.set(date.getMonth() + 1);
    void this.load();
  }

  goToday(): void {
    this.year.set(this.today.getFullYear());
    this.month.set(this.today.getMonth() + 1);
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.data.set(
        await this.api.get<CalendarData>('/calendar', {
          year: this.year(),
          month: this.month(),
          scope: this.scope(),
        }),
      );
    } catch (err) {
      this.error.set(err instanceof ApiError ? err.message : 'The calendar could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }
}
