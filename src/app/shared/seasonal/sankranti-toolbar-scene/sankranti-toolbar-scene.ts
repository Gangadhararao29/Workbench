import { Component, HostListener, inject, signal } from '@angular/core';
import { AppDataService } from '../../../core/app-data.service';

@Component({
  selector: 'app-sankranti-toolbar-scene',
  standalone: true,
  templateUrl: './sankranti-toolbar-scene.html',
  styleUrl: './sankranti-toolbar-scene.css',
})
export class SankrantiToolbarScene {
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
