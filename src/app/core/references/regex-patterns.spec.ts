import { describe, it, expect } from 'vitest';
import { REGEX_PATTERN_CATEGORIES, REGEX_PATTERN_LIBRARY } from './regex-patterns';

describe('regex-patterns', () => {
  it('has unique pattern ids and covers every declared category', () => {
    const ids = REGEX_PATTERN_LIBRARY.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const category of REGEX_PATTERN_CATEGORIES) {
      expect(REGEX_PATTERN_LIBRARY.some((p) => p.category === category)).toBe(true);
    }
  });

  it('compiles every pattern cleanly, matches sampleMatch, and rejects sampleNonMatch', () => {
    for (const entry of REGEX_PATTERN_LIBRARY) {
      const re = new RegExp(entry.pattern, entry.flags);
      expect(re.test(entry.sampleMatch), `Expected ${entry.id} to match "${entry.sampleMatch}"`).toBe(true);

      for (const nonMatch of entry.sampleNonMatch ?? []) {
        const checkRe = new RegExp(entry.pattern, entry.flags);
        expect(checkRe.test(nonMatch), `Expected ${entry.id} NOT to match "${nonMatch}"`).toBe(false);
      }
    }
  });

  it('keeps VS Code supported patterns free of lookarounds and backreferences', () => {
    for (const entry of REGEX_PATTERN_LIBRARY.filter((p) => p.vsCodeSupported)) {
      expect(entry.pattern, `${entry.id} uses lookaround`).not.toMatch(/\(\?[=!<]/);
      expect(entry.pattern, `${entry.id} uses backreference`).not.toMatch(/\\[1-9]/);
    }
  });

  it('includes VS Code supported patterns for .NET, Frontend, and SQL', () => {
    expect(REGEX_PATTERN_LIBRARY.filter((p) => p.category === '.NET' && p.vsCodeSupported).length).toBeGreaterThanOrEqual(5);
    expect(REGEX_PATTERN_LIBRARY.filter((p) => p.category === 'Frontend' && p.vsCodeSupported).length).toBeGreaterThanOrEqual(5);
    expect(REGEX_PATTERN_LIBRARY.filter((p) => p.category === 'SQL' && p.vsCodeSupported).length).toBeGreaterThanOrEqual(5);
  });

  it('handles practical daily developer cases across URLs, .NET, Frontend, and SQL', () => {
    const byId = new Map(REGEX_PATTERN_LIBRARY.map((p) => [p.id, new RegExp(p.pattern, p.flags)]));

    expect(byId.get('url')!.test('http://localhost:4200/tools/regex-library')).toBe(true);
    expect(byId.get('url')!.test('http://127.0.0.1:8080/health?verbose=true')).toBe(true);

    expect(byId.get('dotnet-property')!.test('public string Name { get; private set; }')).toBe(true);
    expect(byId.get('dotnet-async-method')!.test('public async ValueTask<int> CountAsync(')).toBe(true);

    expect(byId.get('fe-es-import')!.test("import type { UserDto } from './models';")).toBe(true);
    expect(byId.get('fe-es-import')!.test("import React from 'react';")).toBe(true);

    const sqlTableRe = byId.get('sql-table-ref')!;
    expect('FROM "public"."orders"'.match(sqlTableRe)?.[1]).toBe('orders');
    expect('JOIN `billing`.`invoices`'.match(sqlTableRe)?.[1]).toBe('invoices');
  });
});
