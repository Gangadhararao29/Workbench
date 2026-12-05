import { describe, it, expect } from 'vitest';
import { REGEX_PATTERN_LIBRARY } from './regex-patterns';

describe('regex-patterns', () => {
  it('compiles every pattern cleanly and matches its sampleMatch', () => {
    for (const entry of REGEX_PATTERN_LIBRARY) {
      const re = new RegExp(entry.pattern, entry.flags);
      expect(re.test(entry.sampleMatch)).toBe(true);
    }
  });

  it('includes VS Code supported patterns for .NET, Frontend, and SQL', () => {
    expect(REGEX_PATTERN_LIBRARY.filter((p) => p.category === '.NET' && p.vsCodeSupported).length).toBeGreaterThanOrEqual(5);
    expect(REGEX_PATTERN_LIBRARY.filter((p) => p.category === 'Frontend' && p.vsCodeSupported).length).toBeGreaterThanOrEqual(5);
    expect(REGEX_PATTERN_LIBRARY.filter((p) => p.category === 'SQL' && p.vsCodeSupported).length).toBeGreaterThanOrEqual(5);
  });
});
