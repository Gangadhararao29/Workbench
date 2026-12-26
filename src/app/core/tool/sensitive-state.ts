const SENSITIVE_KEY_NAMES = new Set([
  'auth',
  'authorization',
  'proxyauthorization',
  'cookie',
  'setcookie',
  'apikey',
  'token',
  'secret',
  'password',
  'credential',
  'connectionstring',
  'dsn',
]);

export function isSensitiveStateKey(name: string): boolean {
  const normalizedName = name.toLowerCase().replace(/[-_]/g, '');
  return (
    SENSITIVE_KEY_NAMES.has(normalizedName) ||
    normalizedName.includes('apikey') ||
    /(?:token|secret|password|credential|authorization|cookie|auth)$/.test(normalizedName)
  );
}

export function redactSensitiveEntries<T extends { key: string; value: string }>(entries: unknown): T[] {
  if (!Array.isArray(entries)) return [];

  let changed = false;
  const redacted: T[] = [];
  for (const entry of entries) {
    if (!isKeyValueEntry(entry)) {
      changed = true;
      continue;
    }
    if (isSensitiveStateKey(entry.key.trim()) && entry.value !== '') {
      changed = true;
      redacted.push({ ...entry, value: '' } as T);
    } else {
      redacted.push(entry as T);
    }
  }

  return changed ? redacted : (entries as T[]);
}

export function redactSensitiveUrl(value: string): string {
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';

    const redactedParams = new URLSearchParams();
    url.searchParams.forEach((paramValue, key) => {
      redactedParams.append(key, isSensitiveStateKey(key) ? '' : paramValue);
    });
    url.search = redactedParams.toString();
    return url.toString();
  } catch {
    return value;
  }
}

function isKeyValueEntry(value: unknown): value is Record<string, unknown> & { key: string; value: string } {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Record<string, unknown>;
  return typeof entry['key'] === 'string' && typeof entry['value'] === 'string';
}
