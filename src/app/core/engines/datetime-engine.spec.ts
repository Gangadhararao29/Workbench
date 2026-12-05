import { describe, it, expect } from 'vitest';
import {
  classifyHolidayForRange,
  computeDateDuration,
  formatAcrossTimezones,
  normalizeHolidayDateKey,
} from './datetime-engine';

describe('datetime-engine', () => {
  it('computes calendar duration and business/weekend days between two dates', () => {
    // Mon 2026-01-05 to Fri 2026-01-16 (12 inclusive days: 10 weekdays + 2 weekend days)
    const start = new Date('2026-01-05T09:00:00Z');
    const end = new Date('2026-01-16T17:30:00Z');
    const res = computeDateDuration(start, end);

    expect(res.isReversed).toBe(false);
    expect(res.totalDays).toBe(11);
    expect(res.days).toBe(11);
    expect(res.hours).toBe(8);
    expect(res.minutes).toBe(30);
    expect(res.calendarDaysInclusive).toBe(12);
    expect(res.businessDays).toBe(10);
    expect(res.weekendDays).toBe(2);
    expect(res.holidayDaysExcluded).toBe(0);
  });

  it('excludes unique weekday holidays in range without double-counting weekends or out-of-range dates', () => {
    const start = new Date('2026-01-05T09:00:00Z');
    const end = new Date('2026-01-16T17:30:00Z');
    const res = computeDateDuration(start, end, {
      holidays: [
        '2026-01-09', // Friday (excluded)
        '2026-01-09', // Duplicate (ignored)
        '2026-01-10', // Saturday (weekend, not subtracted again)
        '2026-01-20', // Out of range (ignored)
      ],
    });

    expect(res.holidayDaysExcluded).toBe(1);
    expect(res.businessDays).toBe(9);
    expect(res.weekendDays).toBe(2);
    expect(classifyHolidayForRange('2026-01-09', start, end)).toBe('excluded');
    expect(classifyHolidayForRange('2026-01-10', start, end)).toBe('weekend');
    expect(classifyHolidayForRange('2026-01-20', start, end)).toBe('out-of-range');
    expect(normalizeHolidayDateKey('2026-02-31')).toBeNull();
  });

  it('formats a date across world IANA timezones', () => {
    const rows = formatAcrossTimezones(new Date('2026-06-01T12:00:00Z'));
    expect(rows.some((r) => r.timeZone === 'UTC' && r.formatted.includes('2026-06-01'))).toBe(true);
    expect(rows.some((r) => r.timeZone === 'Asia/Kolkata')).toBe(true);
  });
});

