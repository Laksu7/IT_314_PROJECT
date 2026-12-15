import { Component, computed, effect, input, output, signal } from '@angular/core';
import { IconComponent } from './ui';
import {
  MONTHS,
  WEEKDAYS_ABBR,
  addDays,
  currentMonth,
  currentYear,
  isWeekend,
  parseISO,
  toISO,
  todayISO,
} from '../core/format';

export interface HolidayRef {
  date: string;
  name: string;
}

export interface BookedRef {
  start: string;
  end: string;
  type: string;
  status: string;
}

interface DayCell {
  date: string;
  day: number;
  inMonth: boolean;
  today: boolean;
  disabled: boolean;
  holiday: string | null;
  booked: string | null;
  isStart: boolean;
  isEnd: boolean;
  inRange: boolean;
  title: string;
}

@Component({
  selector: 'app-date-range-picker',
  standalone: true,
  imports: [IconComponent],
  template: `
    <div class="date-picker">
      <div class="date-picker-head">
        <button type="button" class="icon-btn" (click)="shift(-1)" aria-label="Previous month">
          <app-icon name="chevronLeft" [size]="17" />
        </button>
        <strong>{{ monthLabel() }}</strong>
        <button type="button" class="icon-btn" (click)="shift(1)" aria-label="Next month">
          <app-icon name="chevronRight" [size]="17" />
        </button>
      </div>

      <div class="date-picker-grid">
        @for (name of weekdays; track name) {
          <span class="date-picker-weekday">{{ name }}</span>
        }
        @for (cell of cells(); track cell.date) {
          <button
            type="button"
            [class]="
              'day-cell' +
              (cell.inMonth ? '' : ' day-cell-muted') +
              (cell.disabled ? ' day-cell-disabled' : '') +
              (cell.today ? ' day-cell-today' : '') +
              (cell.isStart || cell.isEnd ? ' day-cell-endpoint' : '') +
              (cell.inRange ? ' day-cell-inrange' : '') +
              (cell.holiday ? ' day-cell-holiday' : '')
            "
            [disabled]="cell.disabled"
            [attr.title]="cell.title"
            (click)="pick(cell)"
          >
            <span>{{ cell.day }}</span>
            @if (cell.holiday || cell.booked) {
              <i class="day-dot" aria-hidden="true"></i>
            }
          </button>
        }
      </div>

      <div class="date-picker-foot">
        <span class="date-picker-hint">Select the first day, then the last day.</span>
        @if (start()) {
          <button type="button" class="link-btn" (click)="clear()">Clear</button>
        }
      </div>

      <div class="date-picker-legend">
        <span><i class="legend-dot legend-holiday"></i>Holiday</span>
        <span><i class="legend-dot legend-booked"></i>Booked</span>
        <span><i class="legend-dot legend-weekend"></i>Weekend</span>
      </div>
    </div>
  `,
})
export class DateRangePickerComponent {
  start = input('');
  end = input('');
  min = input('');
  holidays = input<HolidayRef[]>([]);
  booked = input<BookedRef[]>([]);

  startChange = output<string>();
  endChange = output<string>();

  readonly weekdays = WEEKDAYS_ABBR;
  viewYear = signal(currentYear());
  viewMonth = signal(currentMonth());

  private holidayMap = computed(() => {
    const map = new Map<string, string>();
    for (const holiday of this.holidays()) map.set(holiday.date, holiday.name);
    return map;
  });

  monthLabel = computed(() => `${MONTHS[this.viewMonth() - 1]} ${this.viewYear()}`);

  cells = computed<DayCell[]>(() => {
    const year = this.viewYear();
    const month = this.viewMonth();
    const first = new Date(year, month - 1, 1);
    const gridStart = new Date(first);
    gridStart.setDate(1 - first.getDay());
    const start = this.start();
    const end = this.end();
    const min = this.min();
    const today = todayISO();
    const holidayMap = this.holidayMap();
    const booked = this.booked();

    const cells: DayCell[] = [];
    for (let i = 0; i < 42; i += 1) {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + i);
      const iso = toISO(date);
      const inMonth = date.getMonth() === month - 1;
      const holiday = holidayMap.get(iso) ?? null;
      const booking = booked.find((b) => iso >= b.start && iso <= b.end);
      const beforeMin = !!min && iso < min;
      const disabled = !inMonth || isWeekend(iso) || !!holiday || !!booking || beforeMin;
      const inRange = !!start && !!end && iso > start && iso < end;
      const isStart = !!start && iso === start;
      const isEnd = !!end && iso === end;
      const hints: string[] = [];
      if (holiday) hints.push(`Holiday: ${holiday}`);
      if (booking) hints.push(`Booked: ${booking.type} (${booking.status})`);
      if (isWeekend(iso)) hints.push('Weekend');
      if (beforeMin) hints.push('Before the earliest allowed date');
      cells.push({
        date: iso,
        day: date.getDate(),
        inMonth,
        today: iso === today,
        disabled,
        holiday,
        booked: booking ? booking.type : null,
        isStart,
        isEnd,
        inRange,
        title: hints.length ? hints.join(' · ') : iso === today ? 'Today' : '',
      });
    }
    return cells;
  });

  constructor() {
    effect(() => {
      const anchor = this.start() || this.min() || todayISO();
      const date = parseISO(anchor);
      if (!Number.isNaN(date.getTime())) {
        this.viewYear.set(date.getFullYear());
        this.viewMonth.set(date.getMonth() + 1);
      }
    });
  }

  shift(offset: number): void {
    const date = new Date(this.viewYear(), this.viewMonth() - 1 + offset, 1);
    this.viewYear.set(date.getFullYear());
    this.viewMonth.set(date.getMonth() + 1);
  }

  pick(cell: DayCell): void {
    if (!cell.inMonth || cell.disabled) return;
    const start = this.start();
    const end = this.end();
    if (!start || (start && end)) {
      this.startChange.emit(cell.date);
      this.endChange.emit('');
      return;
    }
    if (!end) {
      if (cell.date < start) {
        this.startChange.emit(cell.date);
        this.endChange.emit('');
      } else {
        this.endChange.emit(cell.date);
      }
    }
  }

  clear(): void {
    this.startChange.emit('');
    this.endChange.emit('');
  }
}
