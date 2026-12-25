import { Component, HostListener, inject, signal } from '@angular/core';
import { AppDataService } from '../../../core/app-data.service';

@Component({
  selector: 'app-diwali-toolbar-scene',
  standalone: true,
  templateUrl: './diwali-toolbar-scene.html',
  styleUrl: './diwali-toolbar-scene.css',
})
export class DiwaliToolbarScene {
  readonly appData = inject(AppDataService);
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
