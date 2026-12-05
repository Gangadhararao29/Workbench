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
  activeTab = signal<'convert' | 'timezones' | 'math' | 'business'>('convert');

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
  private copyTimeout: any = null;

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

  mathOutputs = computed(() => {
    return formatAllTimestampOutputs(this.mathCalculatedDate());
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
    this.input.set(state.input['timestamp']);
    this.timezoneQuery.set(state.input['timezoneQuery']);
    this.adjYear.set(state.input['adjYear']);
    this.adjMonth.set(state.input['adjMonth']);
    this.adjDay.set(state.input['adjDay']);
    this.adjHour.set(state.input['adjHour']);
    this.adjMinute.set(state.input['adjMinute']);
    this.adjSecond.set(state.input['adjSecond']);
    this.mathYears.set(state.input['mathYears']);
    this.mathMonths.set(state.input['mathMonths']);
    this.mathDays.set(state.input['mathDays']);
    this.mathHours.set(state.input['mathHours']);
    this.mathMinutes.set(state.input['mathMinutes']);
    this.mathSeconds.set(state.input['mathSeconds']);
    this.diffDateA.set(state.input['diffDateA']);
    this.diffDateB.set(state.input['diffDateB']);
    this.businessStart.set(state.input['businessStart'] ?? '2026-01-05T09:00:00Z');
    this.businessEnd.set(state.input['businessEnd'] ?? '2026-01-16T17:30:00Z');
    this.businessHolidays.set(
      Array.isArray(state.input['businessHolidays']) ? state.input['businessHolidays'] : [],
    );
    const restoredTab = state.options['activeTab'];
    this.activeTab.set(
      restoredTab === 'convert' ||
        restoredTab === 'timezones' ||
        restoredTab === 'math' ||
        restoredTab === 'business'
        ? restoredTab
        : 'convert',
    );
    this.unit.set(state.options['unit']);
    this.adjusterMode.set(state.options['adjusterMode']);
    this.mathOp.set(state.options['mathOp']);
    this.tickerRunning.set(state.options['tickerRunning']);
  }

  ngOnDestroy() {
    this.stopTicker();
    if (this.copyTimeout) clearTimeout(this.copyTimeout);
  }

  setTab(tab: 'convert' | 'timezones' | 'math' | 'business') {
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
    try {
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
    } catch {
      // ignore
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

  async copyText(text: string, key: string) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.copiedField.set(key);
      if (this.copyTimeout) clearTimeout(this.copyTimeout);
      this.copyTimeout = setTimeout(() => {
        this.copiedField.set(null);
      }, 2000);
    } catch {
      // Fallback
    }
  }

  isCopied(key: string): boolean {
    return this.copiedField() === key;
  }
}
