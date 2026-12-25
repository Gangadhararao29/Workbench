import { Component, HostListener, inject, signal } from '@angular/core';
import { AppDataService } from '../../../core/app-data.service';

export interface ToranLeaf {
  readonly id: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
  readonly shade: 'fresh' | 'deep' | 'sunlit';
  readonly duration: number;
  readonly delay: number;
  readonly hasFlower: boolean;
}

export interface SpringPetal {
  readonly id: number;
  readonly left: number;
  readonly delay: number;
  readonly duration: number;
}

const TORAN_LEAVES: readonly ToranLeaf[] = [
  { id: 1, left: 4, width: 12, height: 19, shade: 'deep', duration: 4.2, delay: -0.4, hasFlower: false },
  { id: 2, left: 9, width: 11, height: 17, shade: 'fresh', duration: 3.7, delay: -1.8, hasFlower: true },
  { id: 3, left: 14, width: 12, height: 20, shade: 'sunlit', duration: 4.6, delay: -0.9, hasFlower: false },
  { id: 4, left: 20, width: 11, height: 18, shade: 'deep', duration: 3.9, delay: -2.5, hasFlower: true },
  { id: 5, left: 26, width: 12, height: 19, shade: 'fresh', duration: 4.4, delay: -1.1, hasFlower: false },
  { id: 6, left: 32, width: 11, height: 17, shade: 'sunlit', duration: 3.6, delay: -2.1, hasFlower: false },
  { id: 7, left: 38, width: 12, height: 20, shade: 'deep', duration: 4.8, delay: -0.6, hasFlower: true },
  { id: 8, left: 44, width: 11, height: 18, shade: 'fresh', duration: 4.0, delay: -1.6, hasFlower: false },
  { id: 9, left: 50, width: 12, height: 20, shade: 'sunlit', duration: 4.5, delay: -2.8, hasFlower: true },
  { id: 10, left: 56, width: 11, height: 18, shade: 'deep', duration: 3.8, delay: -0.3, hasFlower: false },
  { id: 11, left: 62, width: 12, height: 19, shade: 'fresh', duration: 4.3, delay: -1.9, hasFlower: true },
  { id: 12, left: 68, width: 11, height: 17, shade: 'sunlit', duration: 3.5, delay: -1.3, hasFlower: false },
  { id: 13, left: 74, width: 12, height: 20, shade: 'deep', duration: 4.7, delay: -2.4, hasFlower: true },
  { id: 14, left: 80, width: 11, height: 18, shade: 'fresh', duration: 4.1, delay: -0.7, hasFlower: false },
  { id: 15, left: 86, width: 12, height: 19, shade: 'sunlit', duration: 4.4, delay: -1.5, hasFlower: true },
  { id: 16, left: 92, width: 11, height: 18, shade: 'deep', duration: 3.9, delay: -2.2, hasFlower: false },
  { id: 17, left: 96, width: 11, height: 17, shade: 'fresh', duration: 4.2, delay: -1.0, hasFlower: false },
];

const FALLING_PETALS: readonly SpringPetal[] = [
  { id: 1, left: 18, delay: -1.2, duration: 7.4 },
  { id: 2, left: 37, delay: -4.1, duration: 8.6 },
  { id: 3, left: 58, delay: -2.6, duration: 7.9 },
  { id: 4, left: 76, delay: -5.4, duration: 9.1 },
  { id: 5, left: 89, delay: -0.8, duration: 8.2 },
];

@Component({
  selector: 'app-ugadi-toolbar-scene',
  standalone: true,
  templateUrl: './ugadi-toolbar-scene.html',
  styleUrl: './ugadi-toolbar-scene.css',
})
export class UgadiToolbarScene {
  readonly appData = inject(AppDataService);

  readonly leaves = TORAN_LEAVES;
  readonly petals = FALLING_PETALS;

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
