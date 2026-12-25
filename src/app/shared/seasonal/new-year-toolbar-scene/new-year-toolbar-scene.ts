import { Component, HostListener, inject, signal } from '@angular/core';
import { AppDataService } from '../../../core/app-data.service';
import { getNewYearCelebrationYear } from '../../../core/seasonal-theme';

@Component({
  selector: 'app-new-year-toolbar-scene',
  standalone: true,
  templateUrl: './new-year-toolbar-scene.html',
  styleUrl: './new-year-toolbar-scene.css',
})
export class NewYearToolbarScene {
  readonly appData = inject(AppDataService);
  readonly celebrationYear = signal(getNewYearCelebrationYear());
  readonly documentVisible = signal(
    typeof document === 'undefined' || document.visibilityState === 'visible',
  );

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
    this.documentVisible.set(visible);
    if (visible) {
      this.celebrationYear.set(getNewYearCelebrationYear());
    }
  }
}
