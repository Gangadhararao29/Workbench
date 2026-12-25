import { Component, HostListener, inject, signal } from '@angular/core';
import { AppDataService } from '../../../core/app-data.service';

export interface ProcessionPetal {
  readonly id: number;
  readonly left: number;
  readonly tone: 'orange' | 'yellow' | 'red' | 'pink';
  readonly delay: number;
  readonly duration: number;
}

const PROCESSION_PETALS: readonly ProcessionPetal[] = [
  { id: 1, left: 18, tone: 'orange', delay: -1.1, duration: 8.0 },
  { id: 2, left: 34, tone: 'pink', delay: -3.9, duration: 8.8 },
  { id: 3, left: 52, tone: 'yellow', delay: -2.4, duration: 7.6 },
  { id: 4, left: 68, tone: 'red', delay: -5.2, duration: 9.2 },
  { id: 5, left: 42, tone: 'yellow', delay: -0.7, duration: 8.4 },
  { id: 6, left: 62, tone: 'pink', delay: -4.6, duration: 9.0 },
];

@Component({
  selector: 'app-ganesh-toolbar-scene',
  standalone: true,
  templateUrl: './ganesh-toolbar-scene.html',
  styleUrl: './ganesh-toolbar-scene.css',
})
export class GaneshToolbarScene {
  readonly appData = inject(AppDataService);

  readonly petals = PROCESSION_PETALS;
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
