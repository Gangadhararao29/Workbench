import { Component, HostListener, inject, signal } from '@angular/core';
import { AppDataService } from '../../core/app-data.service';
import { DiwaliToolbarScene } from './diwali-toolbar-scene/diwali-toolbar-scene';
import { GaneshToolbarScene } from './ganesh-toolbar-scene/ganesh-toolbar-scene';
import { HoliToolbarScene } from './holi-toolbar-scene/holi-toolbar-scene';
import { NavratriToolbarScene } from './navratri-toolbar-scene/navratri-toolbar-scene';
import { NewYearToolbarScene } from './new-year-toolbar-scene/new-year-toolbar-scene';
import { SankrantiToolbarScene } from './sankranti-toolbar-scene/sankranti-toolbar-scene';
import { UgadiToolbarScene } from './ugadi-toolbar-scene/ugadi-toolbar-scene';

@Component({
  selector: 'app-seasonal-toolbar-scene',
  standalone: true,
  imports: [
    NewYearToolbarScene,
    SankrantiToolbarScene,
    UgadiToolbarScene,
    HoliToolbarScene,
    GaneshToolbarScene,
    NavratriToolbarScene,
    DiwaliToolbarScene,
  ],
  templateUrl: './seasonal-toolbar-scene.html',
  styleUrl: './seasonal-toolbar-scene.css',
})
export class SeasonalToolbarScene {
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
