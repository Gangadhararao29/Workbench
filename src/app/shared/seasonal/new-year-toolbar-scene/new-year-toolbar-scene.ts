import { Component, HostListener, inject, signal } from '@angular/core';
import { AppDataService } from '../../../core/app-data.service';

@Component({
  selector: 'app-new-year-toolbar-scene',
  standalone: true,
  templateUrl: './new-year-toolbar-scene.html',
  styleUrl: './new-year-toolbar-scene.css',
})
export class NewYearToolbarScene {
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
