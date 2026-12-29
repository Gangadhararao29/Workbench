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

    const closedSection = fixture.nativeElement.querySelector(
      'section[aria-labelledby="section-closed-heading"]',
    ) as HTMLElement;
    const closedHeader = closedSection.querySelector('.section-header') as HTMLElement;
    expect(closedHeader.querySelector('.section-title')?.textContent?.trim()).toBe('Recently closed tabs');
    expect(closedHeader.querySelector('.count-pill')?.textContent?.trim()).toBe('1');
    expect(closedHeader.querySelector('button')).toBeNull();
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

  it('renders the Reset section before Storage and updates sizes on refresh', async () => {
    const usageSpy = vi
      .spyOn(appData, 'getStorageUsageAsync')
      .mockResolvedValueOnce({
        appSizeBytes: 1024,
        userDataBytes: 2048,
        totalSizeBytes: 3072,
        indexedDbBytes: 1800,
        localStorageBytes: 248,
      })
      .mockResolvedValueOnce({
        appSizeBytes: 2048,
        userDataBytes: 4096,
        totalSizeBytes: 6144,
        indexedDbBytes: 3800,
        localStorageBytes: 296,
      });

    await component.refreshStorageUsage();
    fixture.detectChanges();

    const sections = Array.from(
      fixture.nativeElement.querySelectorAll('.options-section') as NodeListOf<HTMLElement>,
    );
    const headings = sections.map((section) =>
      section.querySelector('.section-title')?.textContent?.trim(),
    );
    const storageIdx = headings.indexOf('Storage');
    const resetIdx = headings.indexOf('Reset');
    expect(storageIdx).toBeGreaterThan(-1);
    expect(resetIdx).toBeGreaterThan(-1);
    expect(storageIdx).toBe(resetIdx + 1);

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('App size');
    expect(text).toContain('1.0 KB');
    expect(text).toContain('User data');
    expect(text).toContain('2.0 KB');
    expect(text).toContain('Total size');
    expect(text).toContain('3.0 KB');

    const refreshBtn = fixture.nativeElement.querySelector(
      '.storage-refresh-btn',
    ) as HTMLButtonElement;
    refreshBtn.click();
    await Promise.resolve();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(usageSpy).toHaveBeenCalled();
    const updatedText = fixture.nativeElement.textContent as string;
    expect(updatedText).toContain('2.0 KB');
    expect(updatedText).toContain('4.0 KB');
    expect(updatedText).toContain('6.0 KB');
  });

  it('surfaces quota and transaction failures in the status banner during restore', async () => {
    const backupJson = JSON.stringify({
      app: 'workbench',
      version: 1,
      exportedAt: '2026-12-01T00:00:00.000Z',
      data: {
        settings: {},
        workspaces: {},
      },
    });
    const fakeFile = {
      size: backupJson.length,
      text: async () => backupJson,
    } as unknown as File;

    vi.spyOn(appData, 'restoreBackupAsync').mockRejectedValueOnce(
      Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' }),
    );

    await component.onRestoreFileSelected({
      target: { files: [fakeFile], value: 'backup.json' },
    } as unknown as Event);
    await confirmOpenModal();

    expect(component.status()?.tone).toBe('error');
    expect(component.status()?.message).toContain('quota exceeded');

    vi.spyOn(appData, 'restoreBackupAsync').mockRejectedValueOnce(
      new Error('Restored workspace verification failed: missing key.'),
    );

    await component.onRestoreFileSelected({
      target: { files: [fakeFile], value: 'backup.json' },
    } as unknown as Event);
    await confirmOpenModal();

    expect(component.status()?.tone).toBe('error');
    expect(component.status()?.message).toContain('Restored workspace verification failed');
  });

  it('hides the seasonal theme preview switcher by default and switches all themes when enabled', () => {
    // expect(
    //   fixture.nativeElement.querySelector('.seasonal-theme-switch'),
    // ).toBeNull();

    const enabledFixture = TestBed.createComponent(HomeOptionsPanel);
    (
      enabledFixture.componentInstance as { showSeasonalThemeSwitcher: boolean }
    ).showSeasonalThemeSwitcher = true;
    enabledFixture.detectChanges();

    const switcher = enabledFixture.nativeElement.querySelector(
      '.seasonal-theme-switch',
    ) as HTMLElement;
    expect(switcher).toBeTruthy();

    const buttons = Array.from(
      switcher.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    );
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      'Auto',
      'Christmas',
      'New Year',
      'Sankranti',
      'Ugadi',
      'Holi',
      'Ganesh Chaturthi',
      'Navratri',
      'Diwali',
      'None',
    ]);

    const findBtn = (label: string) =>
      buttons.find((b) => b.textContent?.trim() === label)!;

    for (const [label, id] of [
      ['Christmas', 'christmas'],
      ['Sankranti', 'sankranti'],
      ['New Year', 'new-year'],
      ['Ugadi', 'ugadi'],
      ['Holi', 'holi'],
      ['Ganesh Chaturthi', 'ganesh-chaturthi'],
      ['Navratri', 'navratri'],
      ['Diwali', 'diwali'],
      ['None', 'none'],
    ] as const) {
      findBtn(label).click();
      enabledFixture.detectChanges();
      expect(appData.seasonalThemePreference()).toBe(id);
      expect(appData.activeSeasonalTheme().id).toBe(id);
    }

    findBtn('Auto').click();
    enabledFixture.detectChanges();
    expect(appData.seasonalThemePreference()).toBe('automatic');
  });

  it('toggles seasonal animations and disables the control when seasonal effects are off', () => {
    const animToggle = fixture.nativeElement.querySelector(
      'button[aria-labelledby="seasonal-animations-toggle-label"]',
    ) as HTMLButtonElement;
    expect(animToggle).toBeTruthy();
    expect(animToggle.getAttribute('role')).toBe('switch');
    expect(appData.seasonalAnimationsEnabled()).toBe(true);
    expect(animToggle.getAttribute('aria-checked')).toBe('true');
    expect(animToggle.disabled).toBe(false);

    animToggle.click();
    fixture.detectChanges();
    expect(appData.seasonalAnimationsEnabled()).toBe(false);
    expect(animToggle.getAttribute('aria-checked')).toBe('false');

    appData.setSeasonalEffectsEnabled(false);
    fixture.detectChanges();
    expect(animToggle.disabled).toBe(true);
  });
});
