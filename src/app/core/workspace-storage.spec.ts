import { describe, it, expect } from 'vitest';
import { WorkspaceStorage } from './workspace-storage';

describe('WorkspaceStorage', () => {
  it('persists, reads, exports, replaces, and clears fallback workspace entries safely', async () => {
    const storage = new WorkspaceStorage();

    await storage.setAsync('workbench.theme', 'dark', 'settings');
    await storage.setAsync('workbench.instances', [{ id: 'tab-1', toolType: 'json-formatter' }], 'workspaces');

    expect(await storage.getAsync('workbench.theme', 'light', 'settings')).toBe('dark');
    expect(storage.get('workbench.theme', 'light')).toBe('dark');

    const snapshot = await storage.exportAllAsync();
    expect(snapshot.settings['workbench.theme']).toBe('dark');
    expect(Array.isArray(snapshot.workspaces['workbench.instances'])).toBe(true);

    await storage.replaceAllAsync({
      settings: { 'workbench.theme': 'light', __proto__: { polluted: true } } as unknown as Record<string, unknown>,
      workspaces: { customKey: { ok: true } },
    });

    expect(await storage.getAsync('workbench.theme', 'dark', 'settings')).toBe('light');
    expect(await storage.getAsync('customKey', null, 'workspaces')).toEqual({ ok: true });
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();

    await storage.clearAllAsync();
    expect(await storage.getAsync('workbench.theme', 'fallback', 'settings')).toBe('fallback');
    expect(await storage.getAsync('customKey', null, 'workspaces')).toBeNull();
  });

  it('tracks concurrent synchronous set calls via flushAsync()', async () => {
    const storage = new WorkspaceStorage();
    storage.set('alpha', 123, 'settings');
    storage.remove('alpha', 'settings');
    await storage.flushAsync();

    expect(await storage.getAsync('alpha', 'missing', 'settings')).toBe('missing');
  });
});
