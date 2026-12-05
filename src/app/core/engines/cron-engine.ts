export type CronFormat = 'unix5' | 'quartz6';

export interface CronFieldBreakdown {
  label: string;
  raw: string;
  explanation: string;
}

export interface CronEvaluationResult {
  valid: boolean;
  error?: string;
  format: CronFormat;
  description: string;
  fields: CronFieldBreakdown[];
  nextRuns: string[];
}

interface FieldSpec {
  name: string;
  min: number;
  max: number;
  names?: Record<string, number>;
}

const MONTH_NAMES: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

const DOW_NAMES: Record<string, number> = {
  SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
};

const UNIX5_SPECS: FieldSpec[] = [
  { name: 'Minute', min: 0, max: 59 },
  { name: 'Hour', min: 0, max: 23 },
  { name: 'Day of Month', min: 1, max: 31 },
  { name: 'Month', min: 1, max: 12, names: MONTH_NAMES },
  { name: 'Day of Week', min: 0, max: 7, names: DOW_NAMES },
];

const QUARTZ6_SPECS: FieldSpec[] = [
  { name: 'Second', min: 0, max: 59 },
  ...UNIX5_SPECS,
];

function parseValueToken(token: string, spec: FieldSpec): number | null {
  const upper = token.trim().toUpperCase();
  if (spec.names && Object.prototype.hasOwnProperty.call(spec.names, upper)) {
    return spec.names[upper];
  }
  if (!/^\d+$/.test(upper)) return null;
  const n = parseInt(upper, 10);
  if (n < spec.min || n > spec.max) return null;
  return n;
}

function parseCronField(raw: string, spec: FieldSpec): { allowed: Set<number>; explanation: string } {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error(`Missing value for ${spec.name}.`);
  const effectiveStr = trimmed === '?' ? '*' : trimmed;

  const allowed = new Set<number>();
  const parts = effectiveStr.split(',');

  for (const part of parts) {
    const [rangePart, stepPart] = part.split('/');
    if (part.split('/').length > 2) {
      throw new Error(`Invalid step syntax "${part}" in ${spec.name}.`);
    }

    let step = 1;
    if (stepPart !== undefined) {
      if (!/^\d+$/.test(stepPart) || parseInt(stepPart, 10) <= 0) {
        throw new Error(`Invalid step "${stepPart}" in ${spec.name}.`);
      }
      step = parseInt(stepPart, 10);
    }

    let start = spec.min;
    let end = spec.max;

    if (rangePart === '*') {
      start = spec.min;
      end = spec.max === 7 ? 6 : spec.max;
    } else if (rangePart.includes('-')) {
      const [sRaw, eRaw] = rangePart.split('-');
      const s = parseValueToken(sRaw, spec);
      const e = parseValueToken(eRaw, spec);
      if (s === null || e === null || s > e) {
        throw new Error(`Invalid range "${rangePart}" in ${spec.name}.`);
      }
      start = s;
      end = e;
    } else {
      const single = parseValueToken(rangePart, spec);
      if (single === null) {
        throw new Error(`Invalid token "${rangePart}" in ${spec.name} (${spec.min}-${spec.max}).`);
      }
      start = single;
      end = stepPart !== undefined ? (spec.max === 7 ? 6 : spec.max) : single;
    }

    for (let v = start; v <= end; v += step) {
      allowed.add(spec.name === 'Day of Week' && v === 7 ? 0 : v);
    }
  }

  let explanation = trimmed;
  if (effectiveStr === '*') explanation = `Every ${spec.name.toLowerCase()}`;
  else if (effectiveStr.startsWith('*/')) explanation = `Every ${effectiveStr.slice(2)} ${spec.name.toLowerCase()}(s)`;
  else explanation = `At ${effectiveStr}`;

  return { allowed, explanation };
}

function getZonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    weekday: 'short',
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const rawHour = parseInt(map['hour'], 10);
  return {
    month: parseInt(map['month'], 10),
    day: parseInt(map['day'], 10),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: parseInt(map['minute'], 10),
    second: parseInt(map['second'], 10),
    dow: weekdayMap[map['weekday']] ?? 0,
  };
}

function formatPreviewDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  }).format(date);
}

/**
 * Parses and validates either 5-field UNIX cron or 6-field NCrontab/Quartz cron expressions
 * and computes upcoming execution previews in the chosen timezone.
 */
export function evaluateCronExpression(
  expression: string,
  format: CronFormat = 'unix5',
  timeZone = 'UTC',
  count = 8,
  fromDate = new Date(),
): CronEvaluationResult {
  const parts = expression.trim().split(/\s+/).filter(Boolean);
  const specs = format === 'quartz6' ? QUARTZ6_SPECS : UNIX5_SPECS;

  if (parts.length !== specs.length) {
    return {
      valid: false,
      error: `Expected ${specs.length} fields for ${format === 'quartz6' ? '6-field NCrontab/Quartz (sec min hour dom month dow)' : '5-field UNIX cron (min hour dom month dow)'}, got ${parts.length}.`,
      format,
      description: '',
      fields: [],
      nextRuns: [],
    };
  }

  try {
    const parsed = specs.map((spec, idx) => ({
      spec,
      raw: parts[idx],
      ...parseCronField(parts[idx], spec),
    }));

    const fields: CronFieldBreakdown[] = parsed.map((p) => ({
      label: p.spec.name,
      raw: p.raw,
      explanation: p.explanation,
    }));

    const secSet = format === 'quartz6' ? parsed[0].allowed : new Set([0]);
    const offset = format === 'quartz6' ? 1 : 0;
    const minSet = parsed[offset].allowed;
    const hourSet = parsed[offset + 1].allowed;
    const domSet = parsed[offset + 2].allowed;
    const monthSet = parsed[offset + 3].allowed;
    const dowSet = parsed[offset + 4].allowed;
    const domWild = parts[offset + 2] === '*' || parts[offset + 2] === '?';
    const dowWild = parts[offset + 4] === '*' || parts[offset + 4] === '?';

    const nextRuns: string[] = [];
    const stepMs = format === 'quartz6' ? 1000 : 60_000;
    const baseMs =
      format === 'quartz6'
        ? Math.ceil((fromDate.getTime() + 1000) / 1000) * 1000
        : Math.ceil((fromDate.getTime() + 60_000) / 60_000) * 60_000;

    // Scan forward efficiently by skipping non-matching minutes/hours/days when possible
    let cursorMs = baseMs;
    const maxIterations = format === 'quartz6' ? 150_000 : 120_000;

    for (let iter = 0; iter < maxIterations && nextRuns.length < count; iter++) {
      const candidate = new Date(cursorMs);
      const z = getZonedParts(candidate, timeZone);

      if (!monthSet.has(z.month) || !((domWild || dowWild) ? (domSet.has(z.day) && dowSet.has(z.dow)) : (domSet.has(z.day) || dowSet.has(z.dow)))) {
        // Skip forward 1 hour (or 1 minute if near boundary) safely
        cursorMs += format === 'quartz6' ? 60_000 : 60 * 60_000;
        continue;
      }

      if (!hourSet.has(z.hour)) {
        cursorMs += format === 'quartz6' ? 60_000 : 60_000;
        continue;
      }

      if (!minSet.has(z.minute)) {
        cursorMs += 60_000;
        continue;
      }

      if (format === 'quartz6' && !secSet.has(z.second)) {
        cursorMs += 1000;
        continue;
      }

      nextRuns.push(formatPreviewDate(candidate, timeZone));
      cursorMs += stepMs;
    }

    const description = fields.map((f) => `${f.label}: ${f.explanation}`).join(' · ');
    return { valid: true, format, description, fields, nextRuns };
  } catch (err) {
    return {
      valid: false,
      error: (err as Error).message,
      format,
      description: '',
      fields: [],
      nextRuns: [],
    };
  }
}

