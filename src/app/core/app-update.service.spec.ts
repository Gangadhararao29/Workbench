import { TestBed } from '@angular/core/testing';
import { ApplicationRef, DOCUMENT } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { BehaviorSubject, Subject } from 'rxjs';
import { AppUpdateService } from './app-update.service';

describe('AppUpdateService', () => {
  let service: AppUpdateService;
  let versionUpdates: Subject<any>;
  let isStable: BehaviorSubject<boolean>;
  let updates: {
    isEnabled: boolean;
    versionUpdates: Subject<any>;
    checkForUpdate: ReturnType<typeof vi.fn>;
    activateUpdate: ReturnType<typeof vi.fn>;
  };
  let reload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    versionUpdates = new Subject<any>();
    isStable = new BehaviorSubject(false);
    reload = vi.fn();
    updates = {
      isEnabled: true,
      versionUpdates,
      checkForUpdate: vi.fn().mockResolvedValue(true),
      activateUpdate: vi.fn().mockResolvedValue(true),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: SwUpdate, useValue: updates },
        { provide: ApplicationRef, useValue: { isStable } },
        {
          provide: DOCUMENT,
          useValue: {
            visibilityState: 'visible',
            defaultView: { location: { reload } },
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
          },
        },
      ],
    });
    service = TestBed.inject(AppUpdateService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should activate and reload when a ready update is available', async () => {
    service.start();
    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });
    await Promise.resolve();

    expect(updates.activateUpdate).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('should check for an update after the application becomes stable', () => {
    service.start();
    isStable.next(true);

    expect(updates.checkForUpdate).toHaveBeenCalledOnce();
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
