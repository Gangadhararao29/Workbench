import {
  ApplicationRef,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  Injectable,
  Injector,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter, first, fromEvent, interval, merge, startWith, switchMap } from 'rxjs';
import { ActiveOperationsService } from './active-operations.service';
import { ToolInstanceService } from './tool/tool-instance';
import { WorkspaceStorage } from './workspace-storage';

const UPDATE_CHECK_INTERVAL = 6 * 60 * 60 * 1000; // 6 hours
const MIN_VISIBILITY_CHECK_INTERVAL = 5 * 60 * 1000; // 5 minutes
const USER_ACTIVITY_COOLDOWN_MS = 2000;

@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  private readonly updates = inject(SwUpdate, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly applicationRef = inject(ApplicationRef);
  private readonly injector = inject(Injector);
  private readonly storage = inject(WorkspaceStorage, { optional: true });
  private readonly instanceService = inject(ToolInstanceService, { optional: true });
  private readonly activeOps = inject(ActiveOperationsService, { optional: true });

  private started = false;
  private isCheckingForUpdate = false;
  private lastCheckTimestamp = 0;
  private lastUserActivityAt = 0;
  private deferredRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private unrecoverablePending = false;

  readonly updateAvailable = signal(false);
  readonly updateDeferred = signal(false);
  readonly isApplyingUpdate = signal(false);
  readonly lastError = signal<string | null>(null);

  start(): void {
    if (!this.updates?.isEnabled || this.started) return;
    this.started = true;

    this.registerActivityListeners();

    effect(
      () => {
        const active = this.activeOps?.hasActive() ?? false;
        const available = this.updateAvailable();
        const deferred = this.updateDeferred();
        if (!active && this.unrecoverablePending && !this.isApplyingUpdate()) {
          void this.recoverFromUnrecoverableState();
          return;
        }
        if (!active && available && deferred && !this.isApplyingUpdate()) {
          void this.tryApplyPendingUpdate();
        }
      },
      { injector: this.injector },
    );

    this.destroyRef.onDestroy(() => {
      this.clearDeferredTimer();
    });

    this.updates.versionUpdates
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event.type === 'VERSION_READY') {
          this.onVersionReady(event);
        } else if (event.type === 'VERSION_INSTALLATION_FAILED') {
          console.error('Error installing update', event.error);
          this.lastError.set(event.error || 'Service worker update installation failed.');
        }
      });

    this.updates.unrecoverable
      ?.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        console.error('Service worker entered unrecoverable state', event.reason);
        this.lastError.set(event.reason || 'Service worker entered an unrecoverable state.');
        this.unrecoverablePending = true;
        void this.recoverFromUnrecoverableState();
      });

    this.applicationRef.isStable
      .pipe(
        filter(Boolean),
        first(),
        switchMap(() =>
          merge(
            interval(UPDATE_CHECK_INTERVAL).pipe(
              filter(() => this.document.visibilityState !== 'hidden'),
            ),
            fromEvent(this.document, 'visibilitychange').pipe(
              filter(() => this.document.visibilityState === 'visible'),
              filter(() => this.canRunVisibilityCheck()),
            ),
          ).pipe(startWith(null)),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        void this.checkForUpdateAsync();
      });
  }

  private registerActivityListeners(): void {
    const onUserActivity = () => {
      this.lastUserActivityAt = Date.now();
    };
    const onDialogClose = () => {
      if (this.updateAvailable() && this.updateDeferred() && !this.isApplyingUpdate()) {
        queueMicrotask(() => void this.tryApplyPendingUpdate());
      }
    };

    const activityEvents = ['keydown', 'input', 'pointerdown'] as const;
    for (const eventName of activityEvents) {
      this.document.addEventListener?.(eventName, onUserActivity, { passive: true });
    }
    this.document.addEventListener?.('close', onDialogClose, true);
    this.document.addEventListener?.('cancel', onDialogClose, true);

    this.destroyRef.onDestroy(() => {
      for (const eventName of activityEvents) {
        this.document.removeEventListener?.(eventName, onUserActivity);
      }
      this.document.removeEventListener?.('close', onDialogClose, true);
      this.document.removeEventListener?.('cancel', onDialogClose, true);
    });
  }

  private clearDeferredTimer(): void {
    if (this.deferredRetryTimer !== null) {
      clearTimeout(this.deferredRetryTimer);
      this.deferredRetryTimer = null;
    }
  }

  private isOffline(): boolean {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  private canRunVisibilityCheck(): boolean {
    return Date.now() - this.lastCheckTimestamp >= MIN_VISIBILITY_CHECK_INTERVAL;
  }

  private isUserRecentlyActive(): boolean {
    if (this.lastUserActivityAt <= 0) return false;
    return Date.now() - this.lastUserActivityAt < USER_ACTIVITY_COOLDOWN_MS;
  }

  private hasOpenDialog(): boolean {
    return Boolean(this.document.querySelector?.('dialog[open]'));
  }

  private hasBlockingActivity(): boolean {
    if (this.activeOps?.hasActive()) return true;
    if (this.hasOpenDialog()) return true;
    if (this.isUserRecentlyActive()) return true;
    return false;
  }

  private scheduleActivityCooldownRetry(): void {
    this.clearDeferredTimer();
    if (!this.isUserRecentlyActive()) return;
    const elapsed = Date.now() - this.lastUserActivityAt;
    const remaining = Math.max(25, USER_ACTIVITY_COOLDOWN_MS - elapsed + 20);
    this.deferredRetryTimer = setTimeout(() => {
      this.deferredRetryTimer = null;
      if (this.updateAvailable() && !this.isApplyingUpdate()) {
        void this.tryApplyPendingUpdate();
      }
    }, remaining);
  }

  private onVersionReady(_event: VersionReadyEvent): void {
    this.updateAvailable.set(true);
    this.lastError.set(null);
    void this.tryApplyPendingUpdate();
  }

  async checkForUpdateAsync(): Promise<boolean> {
    if (!this.updates?.isEnabled || this.isCheckingForUpdate) return false;
    if (this.updateAvailable() || this.isApplyingUpdate()) return false;
    if (this.isOffline()) return false;

    this.isCheckingForUpdate = true;
    this.lastCheckTimestamp = Date.now();
    try {
      return await this.updates.checkForUpdate();
    } catch (err) {
      console.error('Error checking for update', err);
      return false;
    } finally {
      this.isCheckingForUpdate = false;
    }
  }

  async flushWorkspaceWritesAsync(): Promise<void> {
    if (this.instanceService) {
      await this.instanceService.flushAsync();
    } else if (this.storage) {
      await this.storage.flushAsync();
    }
  }

  async applyUpdateNow(): Promise<boolean> {
    return this.tryApplyPendingUpdate(true);
  }

  private async tryApplyPendingUpdate(force = false): Promise<boolean> {
    if (!this.updates?.isEnabled || !this.updateAvailable() || this.isApplyingUpdate()) {
      return false;
    }

    if (!force && this.hasBlockingActivity()) {
      this.updateDeferred.set(true);
      this.scheduleActivityCooldownRetry();
      return false;
    }

    this.clearDeferredTimer();
    this.isApplyingUpdate.set(true);
    this.updateDeferred.set(false);

    try {
      await this.flushWorkspaceWritesAsync();

      if (!force && this.hasBlockingActivity()) {
        this.isApplyingUpdate.set(false);
        this.updateDeferred.set(true);
        this.scheduleActivityCooldownRetry();
        return false;
      }

      const activated = await this.updates.activateUpdate();
      if (!activated) {
        this.isApplyingUpdate.set(false);
        return false;
      }

      await this.flushWorkspaceWritesAsync();
      this.document.defaultView?.location.reload();
      return true;
    } catch (err) {
      console.error('Error activating update', err);
      this.lastError.set(err instanceof Error ? err.message : 'Error activating update');
      this.isApplyingUpdate.set(false);
      return false;
    }
  }

  private async recoverFromUnrecoverableState(): Promise<void> {
    if (!this.unrecoverablePending || this.isApplyingUpdate()) return;
    if (this.activeOps?.hasActive() || this.hasOpenDialog()) {
      return;
    }

    this.isApplyingUpdate.set(true);
    this.unrecoverablePending = false;
    try {
      await this.flushWorkspaceWritesAsync();
      this.document.defaultView?.location.reload();
    } catch (err) {
      console.error('Error recovering from unrecoverable service worker state', err);
      this.isApplyingUpdate.set(false);
    }
  }
}
