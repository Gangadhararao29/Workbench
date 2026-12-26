import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppDataService } from '../../core/app-data.service';
import { ToolInstanceService } from '../../core/tool/tool-instance';
import { WorkspaceStorage } from '../../core/workspace-storage';
import { SeasonalToolbarScene } from './seasonal-toolbar-scene';

describe('SeasonalToolbarScene', () => {
  let fixture: ComponentFixture<SeasonalToolbarScene>;
  let component: SeasonalToolbarScene;
  let appData: AppDataService;

  beforeEach(async () => {
    try {
      window?.localStorage?.clear();
    } catch {}

    await TestBed.configureTestingModule({
      imports: [SeasonalToolbarScene],
      providers: [
        WorkspaceStorage,
        ToolInstanceService,
        AppDataService,
        {
          provide: Router,
          useValue: { url: '/', navigate: vi.fn() },
        },
      ],
    }).compileComponents();

    appData = TestBed.inject(AppDataService);
    await appData.ready;
    fixture = TestBed.createComponent(SeasonalToolbarScene);
    component = fixture.componentInstance;
  });

  it('keeps the toolbar seasonal scene rendered and marks it paused when hidden', () => {
    appData.setSeasonalEffectsEnabled(true);
    appData.setSeasonalThemePreference('christmas');
    component.documentVisible.set(true);
    fixture.detectChanges();

    const row = fixture.nativeElement.querySelector('.toolbar-winter-row') as HTMLElement | null;
    expect(row).toBeTruthy();
    expect(row?.querySelector('[data-decoration="snowman"]')).toBeTruthy();
    expect(row?.textContent?.trim()).toBe('');
    expect(row?.classList.contains('paused')).toBe(false);

    component.documentVisible.set(false);
    fixture.detectChanges();
    const pausedRow = fixture.nativeElement.querySelector('.toolbar-winter-row') as HTMLElement | null;
    expect(pausedRow).toBeTruthy();
    expect(pausedRow?.classList.contains('paused')).toBe(true);
  });
});
