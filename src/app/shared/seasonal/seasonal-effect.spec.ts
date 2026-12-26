import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppDataService } from '../../core/app-data.service';
import { ToolInstanceService } from '../../core/tool/tool-instance';
import { WorkspaceStorage } from '../../core/workspace-storage';
import { SeasonalEffect } from './seasonal-effect';

describe('SeasonalEffect', () => {
  let fixture: ComponentFixture<SeasonalEffect>;
  let component: SeasonalEffect;
  let appData: AppDataService;

  beforeEach(async () => {
    try {
      window?.localStorage?.clear();
    } catch {}

    await TestBed.configureTestingModule({
      imports: [SeasonalEffect],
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
    fixture = TestBed.createComponent(SeasonalEffect);
    component = fixture.componentInstance;
  });

  it('renders the active seasonal effect when effects are enabled', () => {
    appData.setSeasonalThemePreference('christmas');
    appData.setSeasonalEffectsEnabled(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-snow-effect')).toBeTruthy();
  });

  it('does not render seasonal effects when effects are disabled', () => {
    appData.setSeasonalEffectsEnabled(false);
    appData.setSeasonalThemePreference('new-year');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-new-year-effect')).toBeNull();
    expect(fixture.nativeElement.textContent?.trim()).toBe('');
  });
});
