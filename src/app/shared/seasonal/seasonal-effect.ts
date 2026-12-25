import { Component, inject } from '@angular/core';
import { AppDataService } from '../../core/app-data.service';
import { KiteEffect } from '../kite-effect/kite-effect';
import { NewYearEffect } from '../new-year-effect/new-year-effect';
import { SnowEffect } from '../snow-effect/snow-effect';

@Component({
  selector: 'app-seasonal-effect',
  standalone: true,
  imports: [KiteEffect, NewYearEffect, SnowEffect],
  template: `
    @if (appData.seasonalEffectsEnabled()) {
      @switch (appData.activeSeasonalTheme().id) {
        @case ('new-year') {
          <app-new-year-effect />
        }
        @case ('sankranti') {
          <app-kite-effect />
        }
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
