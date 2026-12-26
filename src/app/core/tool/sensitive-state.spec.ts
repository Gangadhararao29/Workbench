import { describe, expect, it } from 'vitest';
import { redactSensitiveEntries, redactSensitiveUrl } from './sensitive-state';

describe('sensitive state redaction', () => {
  it('redacts credential-like key-value entries while preserving ordinary values', () => {
    const result = redactSensitiveEntries([
      { key: 'Authorization', value: 'Bearer token', enabled: true },
      { key: 'access_token', value: 'token-value', enabled: true },
      { key: 'X-API-Key', value: 'api-key-value', enabled: true },
      { key: 'connectionString', value: 'Server=db;Password=secret', enabled: true },
      { key: 'dsn', value: 'database credentials', enabled: true },
      { key: 'Accept', value: 'application/json', enabled: true },
      { key: 42, value: 'invalid', enabled: true },
    ]);

    expect(result).toEqual([
      { key: 'Authorization', value: '', enabled: true },
      { key: 'access_token', value: '', enabled: true },
      { key: 'X-API-Key', value: '', enabled: true },
      { key: 'connectionString', value: '', enabled: true },
      { key: 'dsn', value: '', enabled: true },
      { key: 'Accept', value: 'application/json', enabled: true },
    ]);
  });

  it('preserves the array reference when no values need redaction', () => {
    const entries = [{ key: 'Accept', value: 'application/json', enabled: true }];
    expect(redactSensitiveEntries(entries)).toBe(entries);
  });

  it('removes URL user information and redacts sensitive query values', () => {
    expect(redactSensitiveUrl('https://user:pass@example.test/path?access_token=secret&tag=a&token=b')).toBe(
      'https://example.test/path?access_token=&tag=a&token=',
    );
  });
});
