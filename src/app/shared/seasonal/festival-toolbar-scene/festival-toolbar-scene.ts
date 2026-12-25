import { Component, HostListener, inject, input, signal } from '@angular/core';
import { AppDataService } from '../../../core/app-data.service';
import type { FestivalEffectTheme } from '../festival-effect/festival-effect';

@Component({
  selector: 'app-festival-toolbar-scene',
  standalone: true,
  templateUrl: './festival-toolbar-scene.html',
  styleUrl: './festival-toolbar-scene.css',
})
export class FestivalToolbarScene {
  readonly appData = inject(AppDataService);
  readonly theme = input.required<FestivalEffectTheme>();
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
