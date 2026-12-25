import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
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

export type ThemeColorField =
  | 'lightPrimary'
  | 'darkPrimary'
  | 'lightBackground'
  | 'darkBackground';

export interface ColorPresetOption {
  readonly id: string;
  readonly name: string;
  readonly color: string;
}

@Component({
  selector: 'app-theme-picker',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatTooltipModule],
  templateUrl: './theme-picker.html',
  styleUrls: ['./theme-picker.css'],
})
export class ThemePicker {
  readonly appData = inject(AppDataService);
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  private readonly popoverEl = viewChild<ElementRef<HTMLElement>>('themePopover');

  readonly isOpen = signal(false);
  readonly computedTheme = this.appData.computedTheme;
  readonly isDark = this.appData.isDark;
  readonly lightPrimaryPresets: readonly ColorPresetOption[] =
    this.appData.lightPrimaryPresets;
  readonly darkPrimaryPresets: readonly ColorPresetOption[] =
    this.appData.darkPrimaryPresets;
  readonly lightBackgroundPresets: readonly ColorPresetOption[] =
    this.appData.lightBackgroundPresets;
  readonly darkBackgroundPresets: readonly ColorPresetOption[] =
    this.appData.darkBackgroundPresets;

  readonly customLightPrimaryExpanded = signal(false);
  readonly customDarkPrimaryExpanded = signal(false);
  readonly customLightBgExpanded = signal(false);
  readonly customDarkBgExpanded = signal(false);

  readonly showLightPrimaryPicker = computed(
    () =>
      this.customLightPrimaryExpanded() ||
      this.computedTheme().lightPrimaryPresetId === null,
  );
  readonly showDarkPrimaryPicker = computed(
    () =>
      this.customDarkPrimaryExpanded() ||
      this.computedTheme().darkPrimaryPresetId === null,
  );
  readonly showLightBgPicker = computed(
    () =>
      this.customLightBgExpanded() ||
      this.computedTheme().lightBackgroundPresetId === null,
  );
  readonly showDarkBgPicker = computed(
    () =>
      this.customDarkBgExpanded() ||
      this.computedTheme().darkBackgroundPresetId === null,
  );

  readonly showLightControls = computed(
    () => this.computedTheme().mode === 'light' || this.computedTheme().mode === 'auto',
  );
  readonly showDarkControls = computed(
    () => this.computedTheme().mode === 'dark' || this.computedTheme().mode === 'auto',
  );

  readonly triggerLabel = computed(() => {
    const theme = this.computedTheme();
    if (theme.mode === 'light') return 'Theme: Light mode';
    if (theme.mode === 'dark') return 'Theme: Dark mode';
    return `Theme: Auto mode (${theme.resolvedMode})`;
  });

  readonly lightPrimaryDraft = signal(this.computedTheme().lightPrimary);
  readonly darkPrimaryDraft = signal(this.computedTheme().darkPrimary);
  readonly lightBackgroundDraft = signal(this.computedTheme().lightBackground);
  readonly darkBackgroundDraft = signal(this.computedTheme().darkBackground);

  constructor() {
    effect(() => {
      const theme = this.computedTheme();
      this.lightPrimaryDraft.set(theme.lightPrimary);
      this.darkPrimaryDraft.set(theme.darkPrimary);
      this.lightBackgroundDraft.set(theme.lightBackground);
      this.darkBackgroundDraft.set(theme.darkBackground);
    });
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

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (!this.isOpen()) return;
    this.closePopover();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isOpen()) return;
    if (typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype) {
      return;
    }
    const target = event.target as Node | null;
    if (target && !this.hostEl.nativeElement.contains(target)) {
      this.isOpen.set(false);
    }
  }

  private closePopover(): void {
    const el = this.popoverEl()?.nativeElement as (HTMLElement & { hidePopover?: () => void }) | undefined;
    if (el && typeof el.hidePopover === 'function') {
      try {
        el.hidePopover();
      } catch {
        // Ignore if popover is already closed.
      }
    }
    this.isOpen.set(false);
  }

  setMode(mode: ThemeMode): void {
    this.appData.setThemeMode(mode);
  }

  selectPreset(field: ThemeColorField, presetId: string): void {
    if (field === 'lightPrimary') {
      this.customLightPrimaryExpanded.set(false);
      this.appData.selectLightPrimaryPreset(presetId);
    } else if (field === 'darkPrimary') {
      this.customDarkPrimaryExpanded.set(false);
      this.appData.selectDarkPrimaryPreset(presetId);
    } else if (field === 'lightBackground') {
      this.customLightBgExpanded.set(false);
      this.appData.selectLightBackgroundPreset(presetId);
    } else {
      this.customDarkBgExpanded.set(false);
      this.appData.selectDarkBackgroundPreset(presetId);
    }
  }

  openCustomPicker(field: ThemeColorField): void {
    if (field === 'lightPrimary') {
      this.customLightPrimaryExpanded.set(true);
    } else if (field === 'darkPrimary') {
      this.customDarkPrimaryExpanded.set(true);
    } else if (field === 'lightBackground') {
      this.customLightBgExpanded.set(true);
    } else {
      this.customDarkBgExpanded.set(true);
    }
  }

  isPresetActive(field: ThemeColorField, presetId: string): boolean {
    const theme = this.computedTheme();
    if (field === 'lightPrimary') {
      return !this.customLightPrimaryExpanded() && theme.lightPrimaryPresetId === presetId;
    }
    if (field === 'darkPrimary') {
      return !this.customDarkPrimaryExpanded() && theme.darkPrimaryPresetId === presetId;
    }
    if (field === 'lightBackground') {
      return !this.customLightBgExpanded() && theme.lightBackgroundPresetId === presetId;
    }
    return !this.customDarkBgExpanded() && theme.darkBackgroundPresetId === presetId;
  }

  isCustomActive(field: ThemeColorField): boolean {
    if (field === 'lightPrimary') return this.showLightPrimaryPicker();
    if (field === 'darkPrimary') return this.showDarkPrimaryPicker();
    if (field === 'lightBackground') return this.showLightBgPicker();
    return this.showDarkBgPicker();
  }

  currentColor(field: ThemeColorField): string {
    const theme = this.computedTheme();
    if (field === 'lightPrimary') return theme.lightPrimary;
    if (field === 'darkPrimary') return theme.darkPrimary;
    if (field === 'lightBackground') return theme.lightBackground;
    return theme.darkBackground;
  }

  draftValue(field: ThemeColorField): string {
    if (field === 'lightPrimary') return this.lightPrimaryDraft();
    if (field === 'darkPrimary') return this.darkPrimaryDraft();
    if (field === 'lightBackground') return this.lightBackgroundDraft();
    return this.darkBackgroundDraft();
  }

  onColorPickerInput(field: ThemeColorField, event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const normalized = normalizeHexColor(input?.value);
    if (!normalized) return;
    this.setDraft(field, normalized);
    this.applyColor(field, normalized);
  }

  onHexInput(field: ThemeColorField, event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const raw = input?.value ?? '';
    this.setDraft(field, raw);
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      this.applyColor(field, normalized);
    }
  }

  commitOrResetDrafts(): void {
    const current = this.computedTheme();
    this.lightPrimaryDraft.set(current.lightPrimary);
    this.darkPrimaryDraft.set(current.darkPrimary);
    this.lightBackgroundDraft.set(current.lightBackground);
    this.darkBackgroundDraft.set(current.darkBackground);
  }

  private setDraft(field: ThemeColorField, value: string): void {
    if (field === 'lightPrimary') {
      this.lightPrimaryDraft.set(value);
    } else if (field === 'darkPrimary') {
      this.darkPrimaryDraft.set(value);
    } else if (field === 'lightBackground') {
      this.lightBackgroundDraft.set(value);
    } else {
      this.darkBackgroundDraft.set(value);
    }
  }

  private applyColor(field: ThemeColorField, color: string): void {
    if (field === 'lightPrimary') {
      this.appData.setLightPrimaryColor(color);
    } else if (field === 'darkPrimary') {
      this.appData.setDarkPrimaryColor(color);
    } else if (field === 'lightBackground') {
      this.appData.setLightBackgroundColor(color);
    } else {
      this.appData.setDarkBackgroundColor(color);
    }
  }
}
