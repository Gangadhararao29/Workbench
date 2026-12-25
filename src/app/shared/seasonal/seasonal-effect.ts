import { Component, inject } from '@angular/core';
import { AppDataService } from '../../core/app-data.service';
import { KiteEffect } from '../kite-effect/kite-effect';
import { SnowEffect } from '../snow-effect/snow-effect';

@Component({
  selector: 'app-seasonal-effect',
  standalone: true,
  imports: [KiteEffect, SnowEffect],
  template: `
    @if (appData.seasonalEffectsEnabled()) {
      @switch (appData.activeSeasonalTheme.id) {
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
