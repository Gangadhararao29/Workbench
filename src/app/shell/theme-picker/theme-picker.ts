import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AppDataService } from '../../core/app-data.service';
import { type ThemeMode, normalizeHexColor } from '../../core/engines/theme-engine';

@Component({
  selector: 'app-theme-picker',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatTooltipModule],
  templateUrl: './theme-picker.html',
  styleUrls: ['./theme-picker.css'],
})
export class ThemePicker {
  readonly appData = inject(AppDataService);
  private readonly popoverEl = viewChild<ElementRef<HTMLElement>>('themePopover');

  readonly isOpen = signal(false);
  readonly computedTheme = this.appData.computedTheme;
  readonly isDark = this.appData.isDark;
  readonly autoLightPresets = this.appData.autoLightPresets;
  readonly autoDarkPresets = this.appData.autoDarkPresets;
  readonly backgroundPresets = this.appData.backgroundPresets;
  readonly primaryPresets = this.appData.primaryPresets;

  readonly customBackgroundExpanded = signal(false);
  readonly customPrimaryExpanded = signal(false);

  readonly showBackgroundPicker = computed(
    () =>
      this.customBackgroundExpanded() ||
      this.computedTheme().backgroundPresetId === null,
  );
  readonly showPrimaryPicker = computed(
    () =>
      this.customPrimaryExpanded() ||
      this.computedTheme().primaryPresetId === null,
  );

  readonly splitCircleGradient = computed(() => {
    const theme = this.computedTheme();
    return this.presetCircleGradient(theme.background, theme.primary);
  });

  readonly backgroundDraft = signal(this.computedTheme().background);
  readonly primaryDraft = signal(this.computedTheme().primary);

  constructor() {
    effect(() => {
      const theme = this.computedTheme();
      this.backgroundDraft.set(theme.background);
      this.primaryDraft.set(theme.primary);
    });
  }

  presetCircleGradient(background: string, primary: string): string {
    return `linear-gradient(135deg, ${background} 50%, ${primary} 50%)`;
  }

  onTriggerClick(): void {
    const el = this.popoverEl()?.nativeElement;
    if (!el) return;
    if (typeof HTMLElement !== 'undefined' && !('showPopover' in HTMLElement.prototype)) {
      this.isOpen.update((v) => !v);
    }
  }

  onPopoverToggle(event: Event): void {
    const toggleEvent = event as Event & { newState?: string };
    if (toggleEvent.newState === 'open' || toggleEvent.newState === 'closed') {
      this.isOpen.set(toggleEvent.newState === 'open');
    }
  }

  toggleDarkLight(): void {
    this.appData.toggleTheme();
  }

  setMode(mode: ThemeMode): void {
    if (mode === 'auto') {
      this.customBackgroundExpanded.set(false);
      this.customPrimaryExpanded.set(false);
    }
    this.appData.setThemeMode(mode);
  }

  syncAutoWithSystem(): void {
    this.appData.syncAutoWithSystem();
  }

  selectAutoLightPreset(presetId: string): void {
    this.appData.selectAutoLightPreset(presetId);
  }

  selectAutoDarkPreset(presetId: string): void {
    this.appData.selectAutoDarkPreset(presetId);
  }

  selectBackgroundPreset(presetId: string): void {
    this.customBackgroundExpanded.set(false);
    this.appData.selectBackgroundPreset(presetId);
  }

  selectPrimaryPreset(presetId: string): void {
    this.customPrimaryExpanded.set(false);
    this.appData.selectPrimaryPreset(presetId);
  }

  openCustomBackground(): void {
    this.customBackgroundExpanded.set(true);
  }

  openCustomPrimary(): void {
    this.customPrimaryExpanded.set(true);
  }

  isBackgroundPresetActive(presetId: string): boolean {
    return (
      !this.customBackgroundExpanded() &&
      this.computedTheme().backgroundPresetId === presetId
    );
  }

  isPrimaryPresetActive(presetId: string): boolean {
    return (
      !this.customPrimaryExpanded() &&
      this.computedTheme().primaryPresetId === presetId
    );
  }

  onBackgroundPicker(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const normalized = normalizeHexColor(input?.value);
    if (!normalized) return;
    this.backgroundDraft.set(normalized);
    this.appData.setBackgroundColor(normalized);
  }

  onPrimaryPicker(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const normalized = normalizeHexColor(input?.value);
    if (!normalized) return;
    this.primaryDraft.set(normalized);
    this.appData.setPrimaryColor(normalized);
  }

  onBackgroundHexInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const raw = input?.value ?? '';
    this.backgroundDraft.set(raw);
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      this.appData.setBackgroundColor(normalized);
    }
  }

  onPrimaryHexInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const raw = input?.value ?? '';
    this.primaryDraft.set(raw);
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      this.appData.setPrimaryColor(normalized);
    }
  }

  commitOrResetDrafts(): void {
    const current = this.computedTheme();
    this.backgroundDraft.set(current.background);
    this.primaryDraft.set(current.primary);
  }
}
