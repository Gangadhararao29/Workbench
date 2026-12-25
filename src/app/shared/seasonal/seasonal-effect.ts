import { Component, inject } from '@angular/core';
import { AppDataService } from '../../core/app-data.service';
import { SnowEffect } from '../snow-effect/snow-effect';

@Component({
  selector: 'app-seasonal-effect',
  standalone: true,
  imports: [SnowEffect],
  template: `
    @if (appData.snowfallEnabled()) {
      @switch (appData.activeSeasonalTheme.id) {
        @case ('christmas') {
          <app-snow-effect />
        }
      }
    }
  `,
})
export class SeasonalEffect {
  readonly appData = inject(AppDataService);
}
