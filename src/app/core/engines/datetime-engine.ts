export interface DateDurationBreakdown {
  isReversed: boolean;
  years: number;
  months: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalDays: number;
  totalWeeks: string;
  totalHours: number;
  totalMinutes: number;
  totalSeconds: number;
  businessDays: number;
  weekendDays: number;
  holidayDaysExcluded: number;
  calendarDaysInclusive: number;
}

export interface DateDurationOptions {
  holidays?: string[];
}

export type HolidayRangeStatus = 'excluded' | 'weekend' | 'out-of-range' | 'invalid';

function parseHolidayUtcDay(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    const ms = Date.UTC(year, month - 1, day);
    const check = new Date(ms);
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    return ms;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

/**
 * Normalizes a date string to a canonical `YYYY-MM-DD` string, or returns null if invalid.
 */
export function normalizeHolidayDateKey(raw: string): string | null {
  const ms = parseHolidayUtcDay(raw);
  if (ms === null) return null;
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * Classifies how a manual holiday affects the business day count for a given range.
 */
export function classifyHolidayForRange(
  holidayRaw: string,
  start: Date,
  end: Date,
): HolidayRangeStatus {
  const hMs = parseHolidayUtcDay(holidayRaw);
  if (hMs === null) return 'invalid';

  const a = end.getTime() < start.getTime() ? end : start;
  const b = end.getTime() < start.getTime() ? start : end;
  const startDay = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const endDay = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());

  if (hMs < startDay || hMs > endDay) return 'out-of-range';
  const dow = new Date(hMs).getUTCDay();
  return dow === 0 || dow === 6 ? 'weekend' : 'excluded';
}

export interface TimezoneConversionRow {
  label: string;
  timeZone: string;
  formatted: string;
  offset: string;
}

export const DEFAULT_TIMEZONES: Array<{ label: string; timeZone: string }> = [
  { label: 'UTC', timeZone: 'UTC' },
  { label: 'New York (US Eastern)', timeZone: 'America/New_York' },
  { label: 'San Francisco (US Pacific)', timeZone: 'America/Los_Angeles' },
  { label: 'London (UK)', timeZone: 'Europe/London' },
  { label: 'Berlin / Paris (CET)', timeZone: 'Europe/Berlin' },
  { label: 'India (IST)', timeZone: 'Asia/Kolkata' },
  { label: 'Singapore', timeZone: 'Asia/Singapore' },
  { label: 'Tokyo', timeZone: 'Asia/Tokyo' },
  { label: 'Sydney', timeZone: 'Australia/Sydney' },
];

export function computeDateDuration(
  start: Date,
  end: Date,
  options?: DateDurationOptions,
): DateDurationBreakdown {
  const isReversed = end.getTime() < start.getTime();
  const a = isReversed ? new Date(end.getTime()) : new Date(start.getTime());
  const b = isReversed ? new Date(start.getTime()) : new Date(end.getTime());

  const diffMs = b.getTime() - a.getTime();
  const totalSeconds = Math.floor(diffMs / 1000);
  const totalMinutes = Math.floor(totalSeconds / 60);
  const totalHours = Math.floor(totalMinutes / 60);
  const totalDays = Math.floor(diffMs / 86_400_000);

  // Calendar breakdown (years, months, days, hours, minutes, seconds) in UTC to avoid DST shifts
  let years = b.getUTCFullYear() - a.getUTCFullYear();
  let months = b.getUTCMonth() - a.getUTCMonth();
  let days = b.getUTCDate() - a.getUTCDate();
  let hours = b.getUTCHours() - a.getUTCHours();
  let minutes = b.getUTCMinutes() - a.getUTCMinutes();
  let seconds = b.getUTCSeconds() - a.getUTCSeconds();

  if (seconds < 0) {
    seconds += 60;
    minutes--;
  }
  if (minutes < 0) {
    minutes += 60;
    hours--;
  }
  if (hours < 0) {
    hours += 24;
    days--;
  }
  if (days < 0) {
    const prevMonthLastDay = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), 0)).getUTCDate();
    days += prevMonthLastDay;
    months--;
  }
  if (months < 0) {
    months += 12;
    years--;
  }

  // Count Mon-Fri business days vs Sat-Sun weekend days (inclusive of calendar date span)
  const startDay = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const endDay = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  const totalSpanDays = Math.floor((endDay - startDay) / 86_400_000) + 1;
  let businessDays = 0;
  let weekendDays = 0;

  if (totalSpanDays <= 40000) {
    const cursor = new Date(startDay);
    for (let i = 0; i < totalSpanDays; i++) {
      const dow = cursor.getUTCDay();
      if (dow === 0 || dow === 6) weekendDays++;
      else businessDays++;
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  } else {
    // Fast O(1) calculation for multi-century ranges
    const fullWeeks = Math.floor(totalSpanDays / 7);
    businessDays = fullWeeks * 5;
    weekendDays = fullWeeks * 2;
    const rem = totalSpanDays % 7;
    const startDow = new Date(startDay).getUTCDay();
    for (let i = 0; i < rem; i++) {
      const dow = (startDow + i) % 7;
      if (dow === 0 || dow === 6) weekendDays++;
      else businessDays++;
    }
  }

  let holidayDaysExcluded = 0;
  if (options?.holidays && options.holidays.length > 0) {
    const uniqueHolidayDays = new Set<number>();
    for (const raw of options.holidays) {
      const hMs = parseHolidayUtcDay(raw);
      if (hMs !== null) uniqueHolidayDays.add(hMs);
    }
    for (const hMs of uniqueHolidayDays) {
      if (hMs < startDay || hMs > endDay) continue;
      const dow = new Date(hMs).getUTCDay();
      if (dow !== 0 && dow !== 6) {
        holidayDaysExcluded++;
      }
    }
    businessDays = Math.max(0, businessDays - holidayDaysExcluded);
  }

  return {
    isReversed,
    years,
    months,
    days,
    hours,
    minutes,
    seconds,
    totalDays,
    totalWeeks: (diffMs / (7 * 86_400_000)).toFixed(2),
    totalHours,
    totalMinutes,
    totalSeconds,
    businessDays,
    weekendDays,
    holidayDaysExcluded,
    calendarDaysInclusive: totalSpanDays,
  };
}

export function formatAcrossTimezones(date: Date): TimezoneConversionRow[] {
  return DEFAULT_TIMEZONES.map((tz) => {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz.timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);

    const offsetParts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz.timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    const offset = offsetParts.find((p) => p.type === 'timeZoneName')?.value ?? '';

    return {
      label: tz.label,
      timeZone: tz.timeZone,
      formatted,
      offset,
    };
  });
}

export function formatStandardDateOutputs(date: Date): Array<{ label: string; value: string }> {
  const pad = (n: number) => String(n).padStart(2, '0');
  const sqlUtc = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
  const dotnetRoundTrip = date.toISOString();
  return [
    { label: 'ISO 8601 (UTC)', value: dotnetRoundTrip },
    { label: 'RFC 2822 / HTTP-Date', value: date.toUTCString() },
    { label: 'Local Readable', value: date.toLocaleString() },
    { label: 'SQL DATETIME2 (UTC)', value: sqlUtc },
    { label: 'Unix Seconds', value: String(Math.floor(date.getTime() / 1000)) },
    { label: 'Unix Milliseconds', value: String(date.getTime()) },
  ];
}

