import { ApplicationRef, DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter, first, fromEvent, interval, merge, startWith, switchMap } from 'rxjs';

const UPDATE_CHECK_INTERVAL = 6 * 60 * 60 * 1000; // 6 hours

@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  private readonly updates = inject(SwUpdate);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly applicationRef = inject(ApplicationRef);
  private started = false;

  start(): void {
    if (!this.updates.isEnabled || this.started) return;
    this.started = true;

    this.updates.versionUpdates
      .pipe(
        filter((event): event is VersionReadyEvent => event.type === 'VERSION_READY'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        void this.updates
          .activateUpdate()
          .then(() => this.document.defaultView?.location.reload())
          .catch((err) => console.error('Error activating update', err));
      });

    this.applicationRef.isStable
      .pipe(
        filter(Boolean),
        first(),
        switchMap(() =>
          merge(
            interval(UPDATE_CHECK_INTERVAL),
            fromEvent(this.document, 'visibilitychange').pipe(
              filter(() => this.document.visibilityState === 'visible'),
            ),
          ).pipe(startWith(null)),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        void this.updates
          .checkForUpdate()
          .catch((err) => console.error('Error checking for update', err));
      });
  }
}
