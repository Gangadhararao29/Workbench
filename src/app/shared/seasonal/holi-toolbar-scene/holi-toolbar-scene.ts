import { Component, HostListener, inject, signal } from '@angular/core';
import { AppDataService } from '../../../core/app-data.service';

@Component({
  selector: 'app-holi-toolbar-scene',
  standalone: true,
  templateUrl: './holi-toolbar-scene.html',
  styleUrl: './holi-toolbar-scene.css',
})
export class HoliToolbarScene {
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
