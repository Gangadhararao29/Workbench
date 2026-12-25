import { Component, HostListener, inject, signal } from '@angular/core';
import { AppDataService } from '../../../core/app-data.service';

export interface NavratriPetal {
  readonly id: number;
  readonly left: number;
  readonly tone: 'red' | 'orange' | 'yellow' | 'pink';
  readonly delay: number;
  readonly duration: number;
}

const NAVRATRI_PETALS: readonly NavratriPetal[] = [
  { id: 1, left: 20, tone: 'red', delay: -1.0, duration: 7.8 },
  { id: 2, left: 36, tone: 'orange', delay: -3.5, duration: 8.6 },
  { id: 3, left: 54, tone: 'yellow', delay: -2.2, duration: 7.4 },
  { id: 4, left: 68, tone: 'pink', delay: -4.8, duration: 9.0 },
  { id: 5, left: 44, tone: 'red', delay: -0.6, duration: 8.2 },
  { id: 6, left: 60, tone: 'orange', delay: -4.1, duration: 8.8 },
];

@Component({
  selector: 'app-navratri-toolbar-scene',
  standalone: true,
  templateUrl: './navratri-toolbar-scene.html',
  styleUrl: './navratri-toolbar-scene.css',
})
export class NavratriToolbarScene {
  readonly appData = inject(AppDataService);

  readonly petals = NAVRATRI_PETALS;
  readonly documentVisible = signal(
    typeof document === 'undefined' || document.visibilityState === 'visible',
  );

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    this.documentVisible.set(
      typeof document === 'undefined' || document.visibilityState === 'visible',
    );
  }
}
