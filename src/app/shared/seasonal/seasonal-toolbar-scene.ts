import { Component, inject } from '@angular/core';
import { AppDataService } from '../../core/app-data.service';

@Component({
  selector: 'app-seasonal-toolbar-scene',
  standalone: true,
  templateUrl: './seasonal-toolbar-scene.html',
  styleUrl: './seasonal-toolbar-scene.css',
})
export class SeasonalToolbarScene {
  readonly appData = inject(AppDataService);
}
