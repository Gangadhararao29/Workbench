import { describe, it, expect } from 'vitest';
import { evaluateCronExpression } from './cron-engine';

describe('cron-engine', () => {
  it('validates 5-field UNIX cron expressions and previews next runs in UTC', () => {
    const base = new Date('2026-01-01T00:00:00Z');
    const res = evaluateCronExpression('*/15 * * * *', 'unix5', 'UTC', 4, base);

    expect(res.valid).toBe(true);
    expect(res.fields).toHaveLength(5);
    expect(res.nextRuns).toHaveLength(4);
    expect(res.nextRuns[0]).toContain('00:15:00');
    expect(res.nextRuns[1]).toContain('00:30:00');
  });

  it('validates 6-field NCrontab/Quartz cron expressions with seconds and rejects wrong field counts', () => {
    const base = new Date('2026-01-01T00:00:00Z');
    const ok = evaluateCronExpression('0/30 * * * * *', 'quartz6', 'UTC', 3, base);
    expect(ok.valid).toBe(true);
    expect(ok.fields).toHaveLength(6);
    expect(ok.nextRuns[0]).toContain('00:00:30');

    const bad = evaluateCronExpression('* * * *', 'unix5');
    expect(bad.valid).toBe(false);
    expect(bad.error).toContain('Expected 5 fields');
  });
});

