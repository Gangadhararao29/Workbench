import {
  Component,
  Injector,
  Input,
  OnInit,
  OnDestroy,
  signal,
  computed,
  effect,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  TimestampInputUnit,
  parseTimestampInput,
  formatAllTimestampOutputs,
  getTimezoneConversions,
  applyDateArithmetic,
  calculateDateDifference,
  POPULAR_TIMEZONES,
  TimezoneInfo,
  FormattedTimestampOutputs,
} from '../../../core/engines/timestamp-engine';
import {
  classifyHolidayForRange,
  computeDateDuration,
  normalizeHolidayDateKey,
  type HolidayRangeStatus,
} from '../../../core/engines/datetime-engine';
import { InstanceService } from '../../../core/tool/tool-instance';
import { ToolState, ToolStateSnapshot } from '../../../core/tool/tool-state';
import { copyWithKeySignal } from '../../../shared/browser-utils';

type TimestampTab = 'convert' | 'timezones' | 'math' | 'business';

function isTimestampTab(value: unknown): value is TimestampTab {
  return value === 'convert' || value === 'timezones' || value === 'math' || value === 'business';
}

function isTimestampInputUnit(value: unknown): value is TimestampInputUnit {
  return (
    value === 'auto' ||
    value === 'seconds' ||
    value === 'milliseconds' ||
    value === 'microseconds' ||
    value === 'nanoseconds' ||
    value === 'iso' ||
    value === 'relative'
  );
}

@Component({
  selector: 'app-timestamp-converter',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './timestamp-converter.html',
  styleUrls: ['./timestamp-converter.css'],
})
export class TimestampConverter implements OnInit, OnDestroy {
  @Input({ required: true }) instanceId!: string;

  private instanceService = inject(InstanceService);
  private injector = inject(Injector);
  private toolState: ToolState | null = null;

  // Tabs: 'convert' | 'timezones' | 'math' | 'business'
  activeTab = signal<TimestampTab>('convert');

  // Live Ticker State
  liveNow = signal<Date>(new Date());
  tickerRunning = signal<boolean>(true);
  private timerId: any = null;

  // Main Converter State
  input = signal<string>(Math.floor(Date.now() / 1000).toString());
  unit = signal<TimestampInputUnit>('auto');

  // Timezone search/filter
  timezoneQuery = signal<string>('');

  // Date Adjuster Fields
  adjusterMode = signal<'local' | 'utc'>('local');
  adjYear = signal<number>(new Date().getFullYear());
  yearDraft = signal<string>(new Date().getFullYear().toString());
  adjMonth = signal<number>(new Date().getMonth() + 1);
  adjDay = signal<number>(new Date().getDate());
  adjHour = signal<number>(new Date().getHours());
  adjMinute = signal<number>(new Date().getMinutes());
  adjSecond = signal<number>(new Date().getSeconds());

  // Date Math State
  mathOp = signal<'add' | 'subtract'>('add');
  mathYears = signal<number>(0);
  mathMonths = signal<number>(0);
  mathDays = signal<number>(7);
  mathHours = signal<number>(0);
  mathMinutes = signal<number>(0);
  mathSeconds = signal<number>(0);

  // Date Difference State
  diffDateA = signal<string>('now');
  diffDateB = signal<string>('+7d');

  // Business Days & Calendar Span State
  businessStart = signal<string>('2026-01-05T09:00:00Z');
  businessEnd = signal<string>('2026-01-16T17:30:00Z');
  businessHolidays = signal<string[]>([]);
  holidayDateDraft = signal<string>('');
  holidayBulkDraft = signal<string>('');

  // Copy Feedback
  copiedField = signal<string | null>(null);

  // Computed Live Outputs
  liveData = computed(() => {
    return formatAllTimestampOutputs(this.liveNow());
  });

  // Computed Parse Result
  parsedResult = computed(() => {
    return parseTimestampInput(this.input(), this.unit());
  });

  // Computed Active Formatted Outputs
  activeOutputs = computed<FormattedTimestampOutputs | null>(() => {
    const res = this.parsedResult();
    if (!res.isValid) return null;
    return formatAllTimestampOutputs(res.date);
  });

  // Timezones for the active date
  allTimezones = computed<TimezoneInfo[]>(() => {
    const date = this.parsedResult().isValid ? this.parsedResult().date : this.liveNow();
    return getTimezoneConversions(date, POPULAR_TIMEZONES);
  });

  filteredTimezones = computed<TimezoneInfo[]>(() => {
    const q = this.timezoneQuery().toLowerCase().trim();
    const list = this.allTimezones();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.city.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        t.offsetFormatted.toLowerCase().includes(q),
    );
  });

  // Date Math Output
  mathCalculatedDate = computed<Date>(() => {
    const baseDate = this.parsedResult().isValid ? this.parsedResult().date : new Date();
    const multiplier = this.mathOp() === 'add' ? 1 : -1;
    return applyDateArithmetic(baseDate, {
      years: this.mathYears() * multiplier,
      months: this.mathMonths() * multiplier,
      days: this.mathDays() * multiplier,
      hours: this.mathHours() * multiplier,
      minutes: this.mathMinutes() * multiplier,
      seconds: this.mathSeconds() * multiplier,
    });
  });

  mathOutputs = computed<FormattedTimestampOutputs | null>(() => {
    const date = this.mathCalculatedDate();
    return Number.isFinite(date.getTime()) ? formatAllTimestampOutputs(date) : null;
  });

  // Date Diff Output
  diffCalculatedResult = computed(() => {
    const parseA = parseTimestampInput(this.diffDateA(), 'auto');
    const parseB = parseTimestampInput(this.diffDateB(), 'auto');

    if (!parseA.isValid || !parseB.isValid) {
      return {
        isValid: false,
        error: !parseA.isValid
          ? `Date A is invalid: ${parseA.errorMessage}`
          : `Date B is invalid: ${parseB.errorMessage}`,
        result: null,
      };
    }

    return {
      isValid: true,
      error: null,
      result: calculateDateDifference(parseA.date, parseB.date),
    };
  });

  // Business Days & Calendar Breakdown Output
  businessDurationResult = computed(() => {
    const parseA = parseTimestampInput(this.businessStart(), 'auto');
    const parseB = parseTimestampInput(this.businessEnd(), 'auto');

    if (!parseA.isValid || !parseB.isValid) {
      return {
        data: null,
        error: !parseA.isValid
          ? `Start date is invalid: ${parseA.errorMessage}`
          : `End date is invalid: ${parseB.errorMessage}`,
      };
    }

    return {
      data: computeDateDuration(parseA.date, parseB.date, {
        holidays: this.businessHolidays(),
      }),
      error: '',
    };
  });

  businessHolidayChips = computed<Array<{ date: string; status: HolidayRangeStatus }>>(() => {
    const parseA = parseTimestampInput(this.businessStart(), 'auto');
    const parseB = parseTimestampInput(this.businessEnd(), 'auto');
    const validRange = parseA.isValid && parseB.isValid;

    return this.businessHolidays().map((date) => ({
      date,
      status: validRange ? classifyHolidayForRange(date, parseA.date, parseB.date) : 'out-of-range',
    }));
  });

  constructor() {
    // Sync interactive adjustment controls whenever parsedResult or adjusterMode updates
    effect(() => {
      this.syncAdjusterFields();
    });
  }

  setAdjusterMode(mode: 'local' | 'utc') {
    this.adjusterMode.set(mode);
    this.syncAdjusterFields();
  }

  private syncAdjusterFields() {
    const res = this.parsedResult();
    if (res.isValid) {
      const d = res.date;
      if (this.adjusterMode() === 'utc') {
        this.adjYear.set(d.getUTCFullYear());
        this.yearDraft.set(d.getUTCFullYear().toString());
        this.adjMonth.set(d.getUTCMonth() + 1);
        this.adjDay.set(d.getUTCDate());
        this.adjHour.set(d.getUTCHours());
        this.adjMinute.set(d.getUTCMinutes());
        this.adjSecond.set(d.getUTCSeconds());
      } else {
        this.adjYear.set(d.getFullYear());
        this.yearDraft.set(d.getFullYear().toString());
        this.adjMonth.set(d.getMonth() + 1);
        this.adjDay.set(d.getDate());
        this.adjHour.set(d.getHours());
        this.adjMinute.set(d.getMinutes());
        this.adjSecond.set(d.getSeconds());
      }
    }
  }

  ngOnInit() {
    this.toolState = new ToolState(this.instanceService, this.instanceId, 'timestamp-converter');
    this.toolState.connect(
      () => this.readToolState(),
      (state) => this.restoreToolState(state),
      this.injector,
    );
    if (this.tickerRunning()) this.startTicker();
  }

  private readToolState(): ToolStateSnapshot {
    return {
      input: {
        timestamp: this.input(),
        timezoneQuery: this.timezoneQuery(),
        adjYear: this.adjYear(),
        adjMonth: this.adjMonth(),
        adjDay: this.adjDay(),
        adjHour: this.adjHour(),
        adjMinute: this.adjMinute(),
        adjSecond: this.adjSecond(),
        mathYears: this.mathYears(),
        mathMonths: this.mathMonths(),
        mathDays: this.mathDays(),
        mathHours: this.mathHours(),
        mathMinutes: this.mathMinutes(),
        mathSeconds: this.mathSeconds(),
        diffDateA: this.diffDateA(),
        diffDateB: this.diffDateB(),
        businessStart: this.businessStart(),
        businessEnd: this.businessEnd(),
        businessHolidays: this.businessHolidays(),
      },
      output: {},
      options: {
        activeTab: this.activeTab(),
        unit: this.unit(),
        adjusterMode: this.adjusterMode(),
        mathOp: this.mathOp(),
        tickerRunning: this.tickerRunning(),
      },
    };
  }

  private restoreToolState(state: ToolStateSnapshot): void {
    const input = state.input;
    const options = state.options;
    this.input.set(this.restoredString(input['timestamp'], this.input()));
    this.timezoneQuery.set(this.restoredString(input['timezoneQuery'], this.timezoneQuery()));
    this.adjYear.set(this.restoredNumber(input['adjYear'], this.adjYear(), 1, 9999));
    this.adjMonth.set(this.restoredNumber(input['adjMonth'], this.adjMonth(), 1, 12));
    this.adjDay.set(this.restoredNumber(input['adjDay'], this.adjDay(), 1, 31));
    this.adjHour.set(this.restoredNumber(input['adjHour'], this.adjHour(), 0, 23));
    this.adjMinute.set(this.restoredNumber(input['adjMinute'], this.adjMinute(), 0, 59));
    this.adjSecond.set(this.restoredNumber(input['adjSecond'], this.adjSecond(), 0, 59));
    this.mathYears.set(this.restoredNumber(input['mathYears'], this.mathYears(), 0));
    this.mathMonths.set(this.restoredNumber(input['mathMonths'], this.mathMonths(), 0));
    this.mathDays.set(this.restoredNumber(input['mathDays'], this.mathDays(), 0));
    this.mathHours.set(this.restoredNumber(input['mathHours'], this.mathHours(), 0));
    this.mathMinutes.set(this.restoredNumber(input['mathMinutes'], this.mathMinutes(), 0));
    this.mathSeconds.set(this.restoredNumber(input['mathSeconds'], this.mathSeconds(), 0));
    this.diffDateA.set(this.restoredString(input['diffDateA'], this.diffDateA()));
    this.diffDateB.set(this.restoredString(input['diffDateB'], this.diffDateB()));
    this.businessStart.set(this.restoredString(input['businessStart'], this.businessStart()));
    this.businessEnd.set(this.restoredString(input['businessEnd'], this.businessEnd()));
    const holidays = Array.isArray(input['businessHolidays'])
      ? input['businessHolidays']
          .filter((date): date is string => typeof date === 'string')
          .map((date) => normalizeHolidayDateKey(date))
          .filter((date): date is string => date !== null)
      : [];
    this.businessHolidays.set(Array.from(new Set(holidays)).sort());
    const restoredTab = state.options['activeTab'];
    this.activeTab.set(isTimestampTab(restoredTab) ? restoredTab : 'convert');
    const restoredUnit = options['unit'];
    this.unit.set(isTimestampInputUnit(restoredUnit) ? restoredUnit : 'auto');
    this.adjusterMode.set(options['adjusterMode'] === 'utc' ? 'utc' : 'local');
    this.mathOp.set(options['mathOp'] === 'subtract' ? 'subtract' : 'add');
    this.tickerRunning.set(typeof options['tickerRunning'] === 'boolean' ? options['tickerRunning'] : true);
  }

  private restoredString(value: unknown, fallback: string): string {
    return typeof value === 'string' ? value : fallback;
  }

  private restoredNumber(
    value: unknown,
    fallback: number,
    min = Number.NEGATIVE_INFINITY,
    max = Number.POSITIVE_INFINITY,
  ): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
      ? value
      : fallback;
  }

  ngOnDestroy() {
    this.stopTicker();
  }

  setTab(tab: TimestampTab) {
    this.activeTab.set(tab);
  }

  swapBusinessDates() {
    const start = this.businessStart();
    this.businessStart.set(this.businessEnd());
    this.businessEnd.set(start);
  }

  addHolidayFromDatePicker() {
    this.addHolidays([this.holidayDateDraft()]);
    this.holidayDateDraft.set('');
  }

  addHolidaysFromText() {
    const raw = this.holidayBulkDraft();
    if (!raw.trim()) return;
    const tokens = raw.split(/[\s,;]+/).filter(Boolean);
    this.addHolidays(tokens);
    this.holidayBulkDraft.set('');
  }

  addHolidays(rawDates: string[]) {
    const normalized = rawDates
      .map((d) => normalizeHolidayDateKey(d))
      .filter((d): d is string => d !== null);
    if (normalized.length === 0) return;

    this.businessHolidays.update((existing) => {
      const merged = new Set([...existing, ...normalized]);
      return Array.from(merged).sort();
    });
  }

  removeHoliday(date: string) {
    this.businessHolidays.update((list) => list.filter((item) => item !== date));
  }

  clearHolidays() {
    this.businessHolidays.set([]);
  }

  startTicker() {
    this.tickerRunning.set(true);
    this.timerId = setInterval(() => {
      this.liveNow.set(new Date());
    }, 1000);
  }

  stopTicker() {
    this.tickerRunning.set(false);
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  toggleTicker() {
    if (this.tickerRunning()) {
      this.stopTicker();
    } else {
      this.liveNow.set(new Date());
      this.startTicker();
    }
  }

  useCurrentTime() {
    const nowSec = Math.floor(Date.now() / 1000).toString();
    this.input.set(nowSec);
    this.unit.set('auto');
  }

  setPreset(preset: string) {
    const now = new Date();
    switch (preset) {
      case 'now':
        this.input.set(Math.floor(Date.now() / 1000).toString());
        break;
      case 'start_today': {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        this.input.set(Math.floor(d.getTime() / 1000).toString());
        break;
      }
      case 'end_today': {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 0);
        this.input.set(Math.floor(d.getTime() / 1000).toString());
        break;
      }
      case 'start_month': {
        const d = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
        this.input.set(Math.floor(d.getTime() / 1000).toString());
        break;
      }
      case 'start_year': {
        const d = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
        this.input.set(Math.floor(d.getTime() / 1000).toString());
        break;
      }
      case 'plus_1h': {
        const d = new Date(Date.now() + 3600 * 1000);
        this.input.set(Math.floor(d.getTime() / 1000).toString());
        break;
      }
      case 'plus_1d': {
        const d = new Date(Date.now() + 24 * 3600 * 1000);
        this.input.set(Math.floor(d.getTime() / 1000).toString());
        break;
      }
      case 'plus_7d': {
        const d = new Date(Date.now() + 7 * 24 * 3600 * 1000);
        this.input.set(Math.floor(d.getTime() / 1000).toString());
        break;
      }
      case 'minus_1d': {
        const d = new Date(Date.now() - 24 * 3600 * 1000);
        this.input.set(Math.floor(d.getTime() / 1000).toString());
        break;
      }
    }
  }

  applyAdjuster() {
    let d: Date;
    if (this.adjusterMode() === 'utc') {
      const utcMs = Date.UTC(
        this.adjYear(),
        this.adjMonth() - 1,
        this.adjDay(),
        this.adjHour(),
        this.adjMinute(),
        this.adjSecond(),
      );
      d = new Date(utcMs);
      if (this.adjYear() < 100) d.setUTCFullYear(this.adjYear());
    } else {
      d = new Date(
        this.adjYear(),
        this.adjMonth() - 1,
        this.adjDay(),
        this.adjHour(),
        this.adjMinute(),
        this.adjSecond(),
      );
      if (this.adjYear() < 100) d.setFullYear(this.adjYear());
    }

    if (!Number.isNaN(d.getTime())) {
      this.input.set(Math.floor(d.getTime() / 1000).toString());
    }
  }

  onYearDraftChange(value: string) {
    this.yearDraft.set(value.replace(/\D/g, '').slice(0, 4));
  }

  commitYearDraft() {
    const year = this.yearDraft();
    const numericYear = Number(year);
    if (/^\d{4}$/.test(year) && numericYear >= 1 && numericYear <= 9999) {
      this.adjYear.set(numericYear);
      this.applyAdjuster();
    } else {
      this.yearDraft.set(this.adjYear().toString());
    }
  }

  copyText(text: string, key: string): void {
    void copyWithKeySignal(text, key, this.copiedField);
  }

  isCopied(key: string): boolean {
    return this.copiedField() === key;
  }
}
