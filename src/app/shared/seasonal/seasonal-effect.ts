import { Component, inject } from '@angular/core';
import { AppDataService } from '../../core/app-data.service';
import { KiteEffect } from '../kite-effect/kite-effect';
import { NewYearEffect } from '../new-year-effect/new-year-effect';
import { SnowEffect } from '../snow-effect/snow-effect';
import { FestivalEffect } from './festival-effect/festival-effect';

@Component({
  selector: 'app-seasonal-effect',
  standalone: true,
  imports: [KiteEffect, NewYearEffect, SnowEffect, FestivalEffect],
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
        @case ('ugadi') {
          <app-festival-effect theme="ugadi" />
        }
        @case ('holi') {
          <app-festival-effect theme="holi" />
        }
        @case ('ganesh-chaturthi') {
          <app-festival-effect theme="ganesh-chaturthi" />
        }
        @case ('navratri') {
          <app-festival-effect theme="navratri" />
        }
        @case ('diwali') {
          <app-festival-effect theme="diwali" />
        }
      }
    }
  `,
})
export class SeasonalEffect {
  readonly appData = inject(AppDataService);
}
