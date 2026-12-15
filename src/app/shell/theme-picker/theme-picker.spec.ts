import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AppDataService, THEME_STORAGE_KEY, THEME_VARS_STORAGE_KEY } from '../../core/app-data.service';
import { ThemePicker } from './theme-picker';

describe('ThemePicker', () => {
  let fixture: ComponentFixture<ThemePicker>;
  let appData: AppDataService;

  beforeEach(async () => {
    try {
      localStorage.clear();
    } catch {}
    document.documentElement.removeAttribute('style');
    document.documentElement.classList.remove('dark-theme');
    document.body.classList.remove('dark-theme');

    await TestBed.configureTestingModule({
      imports: [ThemePicker],
    }).compileComponents();

    appData = TestBed.inject(AppDataService);
    fixture = TestBed.createComponent(ThemePicker);
    fixture.detectChanges();
  });

  it('shows split-circle icon with Auto label and configures default light/dark presets in Auto mode', () => {
    const triggerLabel = fixture.nativeElement.querySelector('.trigger-label') as HTMLElement;
    const triggerSwatch = fixture.nativeElement.querySelector('.trigger-swatch') as HTMLElement;
    expect(triggerLabel.textContent?.trim()).toBe('Auto');
    expect(triggerSwatch.style.background).toContain('linear-gradient');

    const chips = Array.from(
      fixture.nativeElement.querySelectorAll('.swatch-chip') as NodeListOf<HTMLButtonElement>,
    );
    const parchmentBtn = chips.find((btn) => btn.textContent?.includes('Parchment'));
    const midnightBtn = chips.find((btn) => btn.textContent?.includes('Midnight'));
    expect(parchmentBtn).toBeTruthy();
    expect(midnightBtn).toBeTruthy();

    parchmentBtn!.click();
    midnightBtn!.click();
    fixture.detectChanges();

    expect(appData.computedTheme().mode).toBe('auto');
    expect(appData.computedTheme().autoLightPresetId).toBe('parchment');
    expect(appData.computedTheme().autoDarkPresetId).toBe('midnight');
    expect(appData.isDark()).toBe(true);
    expect(triggerLabel.textContent?.trim()).toBe('Auto');

    const quickToggle = fixture.nativeElement.querySelector('.theme-quick-toggle') as HTMLButtonElement;
    quickToggle.click();
    fixture.detectChanges();
    expect(appData.isDark()).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#fdf6e3');
  });

  it('switches to Custom mode, provides independent presets, and shows pickers only when Custom is selected', () => {
    const modeButtons = Array.from(
      fixture.nativeElement.querySelectorAll('.mode-switch-btn') as NodeListOf<HTMLButtonElement>,
    );
    const customModeBtn = modeButtons.find((btn) => btn.textContent?.trim() === 'Custom');
    expect(customModeBtn).toBeTruthy();

    customModeBtn!.click();
    fixture.detectChanges();

    const triggerLabel = fixture.nativeElement.querySelector('.trigger-label') as HTMLElement;
    expect(triggerLabel.textContent?.trim()).toBe('Custom');

    expect(
      fixture.nativeElement.querySelector('input[aria-label="Background hex color"]'),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector('input[aria-label="Primary hex color"]'),
    ).toBeNull();

    const chips = Array.from(
      fixture.nativeElement.querySelectorAll('.swatch-chip') as NodeListOf<HTMLButtonElement>,
    );
    const midnightBtn = chips.find((btn) => btn.textContent?.includes('Midnight'));
    const tangerineBtn = chips.find((btn) => btn.textContent?.includes('Tangerine'));
    midnightBtn!.click();
    tangerineBtn!.click();
    fixture.detectChanges();

    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#1a1b26');

    const customBtns = Array.from(
      fixture.nativeElement.querySelectorAll('.swatch-chip-custom') as NodeListOf<HTMLButtonElement>,
    );
    expect(customBtns).toHaveLength(2);
    customBtns[0].click();
    customBtns[1].click();
    fixture.detectChanges();

    const bgHex = fixture.nativeElement.querySelector(
      'input[aria-label="Background hex color"]',
    ) as HTMLInputElement;
    const primaryHex = fixture.nativeElement.querySelector(
      'input[aria-label="Primary hex color"]',
    ) as HTMLInputElement;
    expect(bgHex).toBeTruthy();
    expect(primaryHex).toBeTruthy();

    bgHex.value = '#101820';
    bgHex.dispatchEvent(new Event('input'));
    primaryHex.value = '#38bdf8';
    primaryHex.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(appData.isDark()).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#101820');

    bgHex.value = '#fffbeb';
    bgHex.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(appData.isDark()).toBe(false);
    expect(document.documentElement.classList.contains('dark-theme')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#fffbeb');
  });

  it('switches back to Auto and clears custom inline variables when reset', () => {
    appData.setCustomTheme('#2e3440', '#ff6c37');
    fixture.detectChanges();
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#2e3440');

    appData.resetThemePreference();
    fixture.detectChanges();

    expect(appData.computedTheme().mode).toBe('auto');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(THEME_VARS_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('');
  });
});
