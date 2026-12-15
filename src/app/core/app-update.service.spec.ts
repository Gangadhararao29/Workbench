import { TestBed } from '@angular/core/testing';
import { ApplicationRef, DOCUMENT } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveOperationsService } from './active-operations.service';
import { AppUpdateService } from './app-update.service';
import { ToolInstanceService } from './tool/tool-instance';
import { WorkspaceStorage } from './workspace-storage';

describe('AppUpdateService', () => {
  let service: AppUpdateService;
  let versionUpdates: Subject<any>;
  let unrecoverable: Subject<any>;
  let isStable: BehaviorSubject<boolean>;
  let activeOps: ActiveOperationsService;
  let flushOrder: string[];
  let instanceFlushSpy: ReturnType<typeof vi.fn>;
  let storageFlushSpy: ReturnType<typeof vi.fn>;
  let docListeners: Map<string, Set<EventListener>>;
  let openDialogMock: object | null;
  let mockDocument: {
    visibilityState: string;
    defaultView: { location: { reload: ReturnType<typeof vi.fn> } };
    addEventListener: ReturnType<typeof vi.fn>;
    removeEventListener: ReturnType<typeof vi.fn>;
    querySelector: ReturnType<typeof vi.fn>;
    dispatchEvent: (event: Event) => boolean;
  };
  let updates: {
    isEnabled: boolean;
    versionUpdates: Subject<any>;
    unrecoverable: Subject<any>;
    checkForUpdate: ReturnType<typeof vi.fn>;
    activateUpdate: ReturnType<typeof vi.fn>;
  };
  let reload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    versionUpdates = new Subject<any>();
    unrecoverable = new Subject<any>();
    isStable = new BehaviorSubject(false);
    flushOrder = [];
    reload = vi.fn(() => {
      flushOrder.push('reload');
    });
    openDialogMock = null;
    docListeners = new Map();

    updates = {
      isEnabled: true,
      versionUpdates,
      unrecoverable,
      checkForUpdate: vi.fn().mockResolvedValue(true),
      activateUpdate: vi.fn(async () => {
        flushOrder.push('activateUpdate');
        return true;
      }),
    };

    instanceFlushSpy = vi.fn(async () => {
      flushOrder.push('instanceFlush');
    });
    storageFlushSpy = vi.fn(async () => {
      flushOrder.push('storageFlush');
    });

    mockDocument = {
      visibilityState: 'visible',
      defaultView: { location: { reload } },
      addEventListener: vi.fn((type: string, listener: EventListener) => {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type)!.add(listener);
      }),
      removeEventListener: vi.fn((type: string, listener: EventListener) => {
        docListeners.get(type)?.delete(listener);
      }),
      querySelector: vi.fn((selector: string) =>
        selector === 'dialog[open]' ? openDialogMock : null,
      ),
      dispatchEvent: (event: Event) => {
        for (const listener of docListeners.get(event.type) ?? []) {
          listener(event);
        }
        return true;
      },
    };

    TestBed.configureTestingModule({
      providers: [
        ActiveOperationsService,
        { provide: SwUpdate, useValue: updates },
        { provide: DOCUMENT, useValue: mockDocument },
        { provide: ToolInstanceService, useValue: { flushAsync: instanceFlushSpy } },
        { provide: WorkspaceStorage, useValue: { flushAsync: storageFlushSpy } },
      ],
    });
    const appRef = TestBed.inject(ApplicationRef);
    Object.defineProperty(appRef, 'isStable', { value: isStable, configurable: true });
    activeOps = TestBed.inject(ActiveOperationsService);
    service = TestBed.inject(AppUpdateService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should flush pending workspace writes, activate, and reload when a ready update is available', async () => {
    service.start();
    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });

    await vi.waitFor(() => {
      expect(reload).toHaveBeenCalledOnce();
    });

    expect(instanceFlushSpy).toHaveBeenCalledTimes(2);
    expect(updates.activateUpdate).toHaveBeenCalledOnce();
    expect(flushOrder).toEqual(['instanceFlush', 'activateUpdate', 'instanceFlush', 'reload']);
  });

  it('waits for pending workspace write flush to complete before activating and reloading', async () => {
    let releaseFlush!: () => void;
    instanceFlushSpy.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseFlush = () => {
            flushOrder.push('instanceFlush');
            resolve();
          };
        }),
    );

    service.start();
    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });
    await Promise.resolve();

    expect(updates.activateUpdate).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();

    releaseFlush();
    await vi.waitFor(() => {
      expect(reload).toHaveBeenCalledOnce();
    });
    expect(flushOrder[0]).toBe('instanceFlush');
    expect(flushOrder[1]).toBe('activateUpdate');
  });

  it('defers reload while an active operation is running and resumes once it finishes', async () => {
    service.start();
    const endOp = activeOps.begin('http-request');

    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });
    await Promise.resolve();

    expect(service.updateAvailable()).toBe(true);
    expect(service.updateDeferred()).toBe(true);
    expect(updates.activateUpdate).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();

    endOp();
    TestBed.flushEffects();

    await vi.waitFor(() => {
      expect(reload).toHaveBeenCalledOnce();
    });
    expect(service.updateDeferred()).toBe(false);
  });

  it('defers reload while an open modal dialog exists and applies once it closes', async () => {
    openDialogMock = {};
    service.start();

    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });
    await Promise.resolve();

    expect(service.updateDeferred()).toBe(true);
    expect(reload).not.toHaveBeenCalled();

    openDialogMock = null;
    mockDocument.dispatchEvent(new Event('close'));

    await vi.waitFor(() => {
      expect(reload).toHaveBeenCalledOnce();
    });
  });

  it('defers reload during recent user input activity and retries after cooldown', async () => {
    vi.useFakeTimers();
    service.start();

    mockDocument.dispatchEvent(new Event('keydown'));
    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });
    await Promise.resolve();

    expect(service.updateDeferred()).toBe(true);
    expect(reload).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2100);
    expect(updates.activateUpdate).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does not reload when activateUpdate resolves to false', async () => {
    updates.activateUpdate.mockResolvedValueOnce(false);
    service.start();

    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });

    await vi.waitFor(() => {
      expect(updates.activateUpdate).toHaveBeenCalledOnce();
    });
    expect(reload).not.toHaveBeenCalled();
    expect(service.isApplyingUpdate()).toBe(false);
  });

  it('should check for an update after the application becomes stable', () => {
    service.start();
    isStable.next(true);

    expect(updates.checkForUpdate).toHaveBeenCalledOnce();
  });

  it('throttles redundant visibilitychange update checks and stops checking once an update is ready', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
    service.start();
    isStable.next(true);

    expect(updates.checkForUpdate).toHaveBeenCalledTimes(1);

    mockDocument.dispatchEvent(new Event('visibilitychange'));
    expect(updates.checkForUpdate).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5 * 60 * 1000 + 10);
    mockDocument.dispatchEvent(new Event('visibilitychange'));
    expect(updates.checkForUpdate).toHaveBeenCalledTimes(2);

    const endOp = activeOps.begin('backup');
    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000 + 10);
    mockDocument.dispatchEvent(new Event('visibilitychange'));
    expect(updates.checkForUpdate).toHaveBeenCalledTimes(2);
    endOp();
  });

  it('flushes writes and waits for active operations before reloading on unrecoverable state', async () => {
    service.start();
    const endOp = activeOps.begin('restore');

    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'Hash mismatch' });
    await Promise.resolve();

    expect(service.lastError()).toBe('Hash mismatch');
    expect(reload).not.toHaveBeenCalled();

    endOp();
    TestBed.flushEffects();

    await vi.waitFor(() => {
      expect(reload).toHaveBeenCalledOnce();
    });
    expect(instanceFlushSpy).toHaveBeenCalled();
  });

  it('should start only once', () => {
    service.start();
    service.start();
    isStable.next(true);

    expect(updates.checkForUpdate).toHaveBeenCalledOnce();
  });

  it('should not start when the service worker is disabled', () => {
    updates.isEnabled = false;
    service.start();
    isStable.next(true);

    expect(updates.checkForUpdate).not.toHaveBeenCalled();
  });
});
