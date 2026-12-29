import { Component, DestroyRef, ElementRef, OnInit, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActiveOperationsService } from '../../core/active-operations.service';
import { AppDataService, type AppStorageUsage, type ParsedBackup } from '../../core/app-data.service';
import type { SeasonalThemePreference } from '../../core/seasonal-theme';
import { findToolDefinition } from '../../core/tool/tool-registry';
import { isQuotaExceededError } from '../../core/workspace-storage';
import { formatBytes } from '../../shared/browser-utils';

type ConfirmKind = 'restore-backup' | 'reset-preferences' | 'clear-closed-tabs' | 'reset-app-data';

interface PendingConfirmDialog {
  kind: ConfirmKind;
  title: string;
  message: string;
  details: string[];
  confirmLabel: string;
  destructive: boolean;
  parsedBackup?: ParsedBackup;
}

interface StatusBanner {
  tone: 'success' | 'error';
  message: string;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;

@Component({
  selector: 'app-home-options-panel',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatTooltipModule],
  templateUrl: './home-options-panel.html',
  styleUrls: ['./home-options-panel.css'],
})
export class HomeOptionsPanel implements OnInit {
  readonly appData = inject(AppDataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly activeOps = inject(ActiveOperationsService, { optional: true });

  private readonly confirmDialog = viewChild<ElementRef<HTMLDialogElement>>('confirmDialog');
  private readonly cancelDialogBtn = viewChild<ElementRef<HTMLButtonElement>>('cancelDialogBtn');
  private readonly restoreFileInput = viewChild<ElementRef<HTMLInputElement>>('restoreFileInput');

  private storageRefreshSeq = 0;
  private endDialogOp: (() => void) | null = null;

  readonly busy = signal(false);
  readonly status = signal<StatusBanner | null>(null);
  readonly pendingDialog = signal<PendingConfirmDialog | null>(null);
  readonly storageUsage = signal<AppStorageUsage | null>(null);
  readonly storageLoading = signal(false);

  /** Set to false to hide the manual seasonal theme switcher before deploying. */
  readonly showSeasonalThemeSwitcher = false;
  readonly seasonalThemeOptions: ReadonlyArray<{
    readonly value: SeasonalThemePreference;
    readonly label: string;
  }> = [
    { value: 'automatic', label: 'Auto' },
    { value: 'christmas', label: 'Christmas' },
    { value: 'new-year', label: 'New Year' },
    { value: 'sankranti', label: 'Sankranti' },
    { value: 'ugadi', label: 'Ugadi' },
    { value: 'holi', label: 'Holi' },
    { value: 'ganesh-chaturthi', label: 'Ganesh Chaturthi' },
    { value: 'navratri', label: 'Navratri' },
    { value: 'diwali', label: 'Diwali' },
    { value: 'none', label: 'None' },
  ];

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.endDialogOp?.();
      this.endDialogOp = null;
    });
  }

  ngOnInit(): void {
    void this.refreshStorageUsage();
  }

  async refreshStorageUsage(): Promise<void> {
    const seq = ++this.storageRefreshSeq;
    this.storageLoading.set(true);
    try {
      const usage = await this.appData.getStorageUsageAsync();
      if (seq === this.storageRefreshSeq) {
        this.storageUsage.set(usage);
      }
    } catch {
      // Storage warning is surfaced by WorkspaceStorage when reads fail.
    } finally {
      if (seq === this.storageRefreshSeq) {
        this.storageLoading.set(false);
      }
    }
  }

  formatSize(bytes: number): string {
    return formatBytes(Math.max(0, Math.round(bytes)));
  }

  storageSharePercent(partBytes: number, totalBytes: number): number {
    if (!Number.isFinite(partBytes) || !Number.isFinite(totalBytes) || totalBytes <= 0 || partBytes <= 0) {
      return 0;
    }
    return Math.min(100, Math.max(0, (partBytes / totalBytes) * 100));
  }

  clearStatus(): void {
    this.status.set(null);
  }

  async onBackupData(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.status.set(null);
    try {
      const stats = await this.appData.downloadBackupAsync();
      this.status.set({
        tone: 'success',
        message: `Backup downloaded (${stats.openTabs} open, ${stats.closedTabs} closed, ${stats.favoriteTools} favorites).`,
      });
    } catch (error) {
      this.status.set({
        tone: 'error',
        message: this.formatOperationError(error, 'Failed to export IndexedDB backup.'),
      });
    } finally {
      this.busy.set(false);
      queueMicrotask(() => void this.refreshStorageUsage());
    }
  }

  triggerRestorePicker(): void {
    if (this.busy()) return;
    this.restoreFileInput()?.nativeElement.click();
  }

  async onRestoreFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (input) {
      input.value = '';
    }
    if (!file) return;

    this.status.set(null);
    if (file.size > MAX_FILE_BYTES) {
      this.status.set({
        tone: 'error',
        message: 'Selected backup file exceeds the 25 MB size limit.',
      });
      return;
    }

    try {
      const raw = await file.text();
      const parsed = this.appData.parseBackup(raw);
      const { stats } = parsed;
      const exportedDate = this.formatTimestamp(stats.exportedAt);

      this.openConfirmModal({
        kind: 'restore-backup',
        title: 'Restore IndexedDB backup?',
        message: 'This will replace your current open tabs, recently closed tabs, tool states, and saved settings.',
        details: [
          `Open tabs: ${stats.openTabs}`,
          `Recently closed tabs: ${stats.closedTabs}`,
          `Favorite tools: ${stats.favoriteTools}`,
          `Exported: ${exportedDate}`,
        ],
        confirmLabel: 'Restore backup',
        destructive: true,
        parsedBackup: parsed,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to read backup file.';
      this.status.set({ tone: 'error', message });
    }
  }

  reopenTab(id: string): void {
    this.appData.reopenClosedTab(id);
    queueMicrotask(() => void this.refreshStorageUsage());
  }

  removeClosedTab(id: string): void {
    this.appData.deleteClosedTab(id);
    queueMicrotask(() => void this.refreshStorageUsage());
  }

  promptClearClosedTabs(): void {
    const count = this.appData.closedTabsCount();
    if (count === 0 || this.busy()) return;
    this.openConfirmModal({
      kind: 'clear-closed-tabs',
      title: 'Clear recently closed tabs?',
      message: `This will permanently remove ${count} recently closed ${count === 1 ? 'tab' : 'tabs'} from history. Open tabs and preferences will stay intact.`,
      details: [],
      confirmLabel: 'Clear closed tabs',
      destructive: true,
    });
  }

  promptResetPreferences(): void {
    if (this.busy()) return;
    this.openConfirmModal({
      kind: 'reset-preferences',
      title: 'Reset local preferences?',
      message: 'This will restore default local preferences while keeping your open and closed tabs.',
      details: [
        'Theme reverts to system preference',
        this.appData.activeSeasonalTheme().resetDetail,
        'Sidebar favorite tools cleared',
        'External tool bookmarks cleared',
      ],
      confirmLabel: 'Reset preferences',
      destructive: true,
    });
  }

  promptResetAppData(): void {
    if (this.busy()) return;
    this.openConfirmModal({
      kind: 'reset-app-data',
      title: 'Reset all app data?',
      message: 'This permanently wipes all locally stored IndexedDB workspaces and browser preferences. This action cannot be undone.',
      details: [
        `All open tabs (${this.appData.openTabsCount()}) and tool states`,
        `All recently closed tabs (${this.appData.closedTabsCount()})`,
        `All favorite tools (${this.appData.favoriteToolsCount()}) and local preferences`,
      ],
      confirmLabel: 'Reset app data',
      destructive: true,
    });
  }

  toolCategoryLabel(toolType: string): string {
    return findToolDefinition(toolType)?.group.label ?? 'Tool';
  }

  formatClosedTime(closedAt?: number): string {
    if (!closedAt) return 'Closed';
    const diffMs = Date.now() - closedAt;
    if (diffMs < 60_000) return 'Just now';
    const mins = Math.floor(diffMs / 60_000);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  }

  private formatTimestamp(iso: string): string {
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? iso : parsed.toLocaleString();
  }

  private openConfirmModal(dialog: PendingConfirmDialog): void {
    this.endDialogOp?.();
    this.endDialogOp = this.activeOps?.begin('confirmation-dialog') ?? null;
    this.pendingDialog.set(dialog);
    queueMicrotask(() => {
      const dialogEl = this.confirmDialog()?.nativeElement;
      if (!dialogEl) return;
      dialogEl.returnValue = '';
      if (!dialogEl.open) {
        dialogEl.showModal();
      }
      this.cancelDialogBtn()?.nativeElement.focus();
    });
  }

  onDialogCancel(): void {
    const dialogEl = this.confirmDialog()?.nativeElement;
    if (dialogEl) {
      dialogEl.returnValue = 'cancel';
    }
  }

  onDialogClose(): void {
    const dialogEl = this.confirmDialog()?.nativeElement;
    const result = dialogEl?.returnValue ?? '';
    if (dialogEl) {
      dialogEl.returnValue = '';
    }
    const pending = this.pendingDialog();
    this.pendingDialog.set(null);
    if (result === 'confirm' && pending) {
      const endActionOp = this.activeOps?.begin(pending.kind) ?? null;
      this.endDialogOp?.();
      this.endDialogOp = null;
      void this.executeConfirmedAction(pending).finally(() => {
        endActionOp?.();
      });
    } else {
      this.endDialogOp?.();
      this.endDialogOp = null;
    }
  }

  private formatOperationError(error: unknown, fallback: string): string {
    if (isQuotaExceededError(error)) {
      return 'Browser storage quota exceeded. Free up space or export a backup before retrying.';
    }
    if (error instanceof Error && error.message.trim()) {
      return error.message;
    }
    return fallback;
  }

  private async executeConfirmedAction(pending: PendingConfirmDialog): Promise<void> {
    this.busy.set(true);
    this.status.set(null);
    try {
      switch (pending.kind) {
        case 'restore-backup': {
          if (!pending.parsedBackup) return;
          const stats = await this.appData.restoreBackupAsync(pending.parsedBackup);
          this.status.set({
            tone: 'success',
            message: `Restored ${stats.openTabs} open tabs, ${stats.closedTabs} closed tabs, and ${stats.favoriteTools} favorites.`,
          });
          break;
        }
        case 'clear-closed-tabs': {
          this.appData.clearRecentlyClosedTabs();
          this.status.set({
            tone: 'success',
            message: 'Recently closed tabs cleared.',
          });
          break;
        }
        case 'reset-preferences': {
          await this.appData.resetLocalPreferencesAsync();
          this.status.set({
            tone: 'success',
            message: 'Local preferences reset to defaults.',
          });
          break;
        }
        case 'reset-app-data': {
          await this.appData.resetAppDataAsync();
          this.status.set({
            tone: 'success',
            message: 'All app data and local preferences have been reset.',
          });
          break;
        }
      }
    } catch (error) {
      this.status.set({
        tone: 'error',
        message: this.formatOperationError(error, 'Operation failed. Please try again.'),
      });
    } finally {
      this.busy.set(false);
      queueMicrotask(() => void this.refreshStorageUsage());
    }
  }
}
