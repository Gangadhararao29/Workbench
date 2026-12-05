import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppDataService, THEME_STORAGE_KEY } from '../../core/app-data.service';
import { ToolInstanceService } from '../../core/tool/tool-instance';
import { WorkspaceStorage } from '../../core/workspace-storage';
import { HomeOptionsPanel } from './home-options-panel';

describe('HomeOptionsPanel', () => {
  let fixture: ComponentFixture<HomeOptionsPanel>;
  let component: HomeOptionsPanel;
  let appData: AppDataService;
  let instanceService: ToolInstanceService;
  let router: { url: string; navigate: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    try {
      window?.localStorage?.clear();
    } catch {}

    router = {
      url: '/',
      navigate: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [HomeOptionsPanel],
      providers: [
        WorkspaceStorage,
        ToolInstanceService,
        AppDataService,
        { provide: Router, useValue: router },
      ],
    }).compileComponents();

    appData = TestBed.inject(AppDataService);
    instanceService = TestBed.inject(ToolInstanceService);
    await instanceService.ready;
    await appData.ready;

    fixture = TestBed.createComponent(HomeOptionsPanel);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  async function confirmOpenModal(): Promise<void> {
    await Promise.resolve();
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.hasAttribute('open')).toBe(true);
    dialog.close('confirm');
    await Promise.resolve();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('renders backup/restore, recently closed tabs, and reset sections with live counts', () => {
    instanceService.open('json-formatter', 'json');
    const closed = instanceService.open('sql-formatter', 'sql');
    instanceService.close(closed.id);
    appData.toggleFavoriteTool('json-formatter');
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Backup & restore');
    expect(text).toContain('Recently closed tabs');
    expect(text).toContain('Reset local preferences');
    expect(text).toContain('Clear recently closed tabs');
    expect(text).toContain('Reset app data');
    expect(text).toContain('1 open');
    expect(text).toContain('1 closed');
    expect(text).toContain('1 favorites');
    expect(text).toContain(closed.label);
  });

  it('triggers backup download and shows status confirmation', async () => {
    const downloadSpy = vi.spyOn(appData, 'downloadBackupAsync').mockResolvedValue({
      openTabs: 2,
      closedTabs: 1,
      favoriteTools: 3,
      settingsKeys: 1,
      workspaceKeys: 2,
      exportedAt: '2026-12-01T00:00:00.000Z',
    });

    await component.onBackupData();
    fixture.detectChanges();

    expect(downloadSpy).toHaveBeenCalledTimes(1);
    expect(component.status()?.tone).toBe('success');
    expect(fixture.nativeElement.textContent).toContain('Backup downloaded (2 open, 1 closed, 3 favorites).');
  });

  it('validates selected backup file, confirms in modal, and restores data', async () => {
    const backupJson = JSON.stringify({
      app: 'workbench',
      version: 1,
      exportedAt: '2026-12-01T00:00:00.000Z',
      data: {
        settings: { 'workbench.favorite-tools': ['guid-generator'] },
        workspaces: {
          'workbench.instances': [
            {
              id: 'restored-tab',
              toolType: 'guid-generator',
              label: 'Restored GUID',
              groupId: 'general',
              config: {},
              state: { input: {}, output: {}, options: {} },
            },
          ],
        },
      },
    });

    const fakeFile = {
      size: backupJson.length,
      text: async () => backupJson,
    } as unknown as File;

    await component.onRestoreFileSelected({
      target: { files: [fakeFile], value: 'backup.json' },
    } as unknown as Event);

    await confirmOpenModal();

    expect(appData.openTabsCount()).toBe(1);
    expect(appData.favoriteTools()).toEqual(['guid-generator']);
    expect(component.status()?.tone).toBe('success');
  });

  it('shows an error banner when restoring an invalid backup file', async () => {
    const invalidFile = {
      size: 12,
      text: async () => '{invalid-json',
    } as unknown as File;

    await component.onRestoreFileSelected({
      target: { files: [invalidFile], value: 'bad.json' },
    } as unknown as Event);
    fixture.detectChanges();

    expect(component.status()?.tone).toBe('error');
    expect(fixture.nativeElement.textContent).toContain('Backup file is not valid JSON.');
  });

  it('reopens and removes recently closed tabs', () => {
    const tab = instanceService.open('guid-generator', 'general');
    instanceService.close(tab.id);
    fixture.detectChanges();

    component.reopenTab(tab.id);
    expect(appData.openTabsCount()).toBe(1);
    expect(appData.closedTabsCount()).toBe(0);
    expect(router.navigate).toHaveBeenCalledWith(['/tools', 'guid-generator']);

    instanceService.close(tab.id);
    expect(appData.closedTabsCount()).toBe(1);
    component.removeClosedTab(tab.id);
    expect(appData.closedTabsCount()).toBe(0);
  });

  it('clears recently closed tabs after confirmation', async () => {
    const tab = instanceService.open('guid-generator', 'general');
    instanceService.close(tab.id);
    fixture.detectChanges();

    component.promptClearClosedTabs();
    await confirmOpenModal();

    expect(appData.closedTabsCount()).toBe(0);
    expect(component.status()?.message).toContain('Recently closed tabs cleared.');
  });

  it('resets local preferences after confirmation while keeping tabs', async () => {
    instanceService.open('json-formatter', 'json');
    appData.toggleFavoriteTool('json-formatter');
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    fixture.detectChanges();

    component.promptResetPreferences();
    await confirmOpenModal();

    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(appData.favoriteTools()).toEqual([]);
    expect(appData.openTabsCount()).toBe(1);
    expect(component.status()?.message).toContain('Local preferences reset to defaults.');
  });

  it('resets all app data after confirmation', async () => {
    instanceService.open('json-formatter', 'json');
    const closed = instanceService.open('sql-formatter', 'sql');
    instanceService.close(closed.id);
    appData.toggleFavoriteTool('json-formatter');
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    fixture.detectChanges();

    component.promptResetAppData();
    await confirmOpenModal();

    expect(appData.openTabsCount()).toBe(0);
    expect(appData.closedTabsCount()).toBe(0);
    expect(appData.favoriteTools()).toEqual([]);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(component.status()?.message).toContain('All app data and local preferences have been reset.');
  });
});
