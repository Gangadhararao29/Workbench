import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  AppDataService,
  THEME_STORAGE_KEY,
  THEME_VARS_STORAGE_KEY,
} from '../../core/app-data.service';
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

  function modeButton(label: 'Light' | 'Dark' | 'Auto'): HTMLButtonElement {
    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('.mode-switch-btn') as NodeListOf<HTMLButtonElement>,
    );
    const match = buttons.find((btn) => btn.textContent?.trim() === label);
    expect(match).toBeTruthy();
    return match!;
  }

  function sectionHeadings(): string[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll('.section-heading') as NodeListOf<HTMLElement>,
    ).map((el) => el.textContent?.trim() ?? '');
  }

  it('renders a single theme button with dynamic icon for Auto, Light, and Dark modes', () => {
    const buttons = fixture.nativeElement.querySelectorAll('.theme-picker-trigger');
    expect(buttons).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.theme-quick-toggle')).toBeNull();

    // Default: Auto mode shows routine icon
    expect(appData.computedTheme().mode).toBe('auto');
    expect(
      fixture.nativeElement.querySelector('.theme-picker-trigger mat-icon')?.textContent?.trim(),
    ).toBe('routine');

    // Light mode shows sun icon
    modeButton('Light').click();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.theme-picker-trigger mat-icon')?.textContent?.trim(),
    ).toBe('light_mode');

    // Dark mode shows moon icon
    modeButton('Dark').click();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.theme-picker-trigger mat-icon')?.textContent?.trim(),
    ).toBe('dark_mode');

    // Back to Auto
    modeButton('Auto').click();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.theme-picker-trigger mat-icon')?.textContent?.trim(),
    ).toBe('routine');
  });

  it('shows the right color sections for each appearance mode', () => {
    // Auto mode: both light and dark primary + background controls
    expect(sectionHeadings()).toEqual([
      'Light primary color',
      'Light background',
      'Dark primary color',
      'Dark background',
    ]);

    // Light mode: Primary color + Light background
    modeButton('Light').click();
    fixture.detectChanges();
    expect(sectionHeadings()).toEqual(['Primary color', 'Light background']);

    // Dark mode: Primary color + Dark background
    modeButton('Dark').click();
    fixture.detectChanges();
    expect(sectionHeadings()).toEqual(['Primary color', 'Dark background']);
  });

  it('preserves independently selected light/dark primaries and backgrounds across mode switches', () => {
    const lightPrimarySection = fixture.nativeElement.querySelector(
      '[aria-labelledby="theme-light-primary-heading"]',
    ) as HTMLElement;
    const lightSection = fixture.nativeElement.querySelector(
      '[aria-labelledby="theme-light-bg-heading"]',
    ) as HTMLElement;
    const darkPrimarySection = fixture.nativeElement.querySelector(
      '[aria-labelledby="theme-dark-primary-heading"]',
    ) as HTMLElement;
    const darkSection = fixture.nativeElement.querySelector(
      '[aria-labelledby="theme-dark-bg-heading"]',
    ) as HTMLElement;

    const findChip = (root: HTMLElement, name: string) =>
      Array.from(root.querySelectorAll('.swatch-chip') as NodeListOf<HTMLButtonElement>).find(
        (btn) => btn.textContent?.includes(name),
      )!;

    findChip(lightPrimarySection, 'Rust').click();
    findChip(lightSection, 'Parchment').click();
    findChip(darkPrimarySection, 'Lavender').click();
    findChip(darkSection, 'Midnight').click();
    fixture.detectChanges();

    expect(lightPrimarySection.querySelectorAll('.swatch-chip')).toHaveLength(9);
    expect(darkPrimarySection.querySelectorAll('.swatch-chip')).toHaveLength(9);
    expect(lightSection.querySelectorAll('.swatch-chip')).toHaveLength(6);
    expect(darkSection.querySelectorAll('.swatch-chip')).toHaveLength(6);

    expect(appData.themePreference()).toEqual({
      mode: 'auto',
      lightPrimary: '#c2410c',
      darkPrimary: '#c4b5fd',
      lightBackground: '#fdf6e3',
      darkBackground: '#1a1b26',
    });

    // Switch to Light -> applies light primary & background, retains dark
    modeButton('Light').click();
    fixture.detectChanges();
    expect(appData.isDark()).toBe(false);
    expect(appData.computedTheme().primary).toBe('#c2410c');
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#fdf6e3');
    expect(appData.themePreference().darkPrimary).toBe('#c4b5fd');
    expect(appData.themePreference().darkBackground).toBe('#1a1b26');

    // Switch to Dark -> applies dark primary & background, retains light
    modeButton('Dark').click();
    fixture.detectChanges();
    expect(appData.isDark()).toBe(true);
    expect(appData.computedTheme().primary).toBe('#c4b5fd');
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#1a1b26');
    expect(appData.themePreference().lightPrimary).toBe('#c2410c');
    expect(appData.themePreference().lightBackground).toBe('#fdf6e3');

    // Switch back to Auto -> all four remain intact
    modeButton('Auto').click();
    fixture.detectChanges();
    expect(appData.themePreference()).toEqual({
      mode: 'auto',
      lightPrimary: '#c2410c',
      darkPrimary: '#c4b5fd',
      lightBackground: '#fdf6e3',
      darkBackground: '#1a1b26',
    });
  });

  it('supports custom color picker input and clears overrides on reset', () => {
    modeButton('Light').click();
    fixture.detectChanges();

    const customBtns = Array.from(
      fixture.nativeElement.querySelectorAll('.swatch-chip-custom') as NodeListOf<HTMLButtonElement>,
    );
    expect(customBtns).toHaveLength(2);
    customBtns[0].click(); // Primary custom
    customBtns[1].click(); // Light background custom
    fixture.detectChanges();

    const primaryHex = fixture.nativeElement.querySelector(
      'input[aria-label="Primary color hex value"]',
    ) as HTMLInputElement;
    const lightHex = fixture.nativeElement.querySelector(
      'input[aria-label="Light background hex value"]',
    ) as HTMLInputElement;
    expect(primaryHex).toBeTruthy();
    expect(lightHex).toBeTruthy();

    primaryHex.value = '#38bdf8';
    primaryHex.dispatchEvent(new Event('input'));
    lightHex.value = '#fffbeb';
    lightHex.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(appData.themePreference().lightPrimary).toBe('#38bdf8');
    expect(appData.themePreference().lightBackground).toBe('#fffbeb');
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('#fffbeb');

    appData.resetThemePreference();
    fixture.detectChanges();

    expect(appData.computedTheme().mode).toBe('auto');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(THEME_VARS_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--mat-sys-surface')).toBe('');
  });
});
