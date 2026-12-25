import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../core/app-data.service';
import { SnowEffect } from './snow-effect';

describe('SnowEffect', () => {
  let fixture: ComponentFixture<SnowEffect>;
  let appDataMock: {
    seasonalEffectsEnabled: ReturnType<typeof signal<boolean>>;
    seasonalEffectIntensity: ReturnType<typeof signal<SeasonalEffectIntensity>>;
  };

  beforeEach(async () => {
    appDataMock = {
      seasonalEffectsEnabled: signal(true),
      seasonalEffectIntensity: signal<SeasonalEffectIntensity>('normal'),
    };

    await TestBed.configureTestingModule({
      imports: [SnowEffect],
      providers: [{ provide: AppDataService, useValue: appDataMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(SnowEffect);
    fixture.detectChanges();
  });

  it('renders the normal snowfall overlay with layered flakes and crystals', () => {
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.snowfall')).toBeTruthy();
    expect(element.querySelectorAll('.snowflake')).toHaveLength(36);
    expect(element.querySelectorAll('.flake-crystal').length).toBeGreaterThan(0);
    expect(element.querySelectorAll('.flake-far').length).toBeGreaterThan(0);
    expect(element.querySelectorAll('.flake-near').length).toBeGreaterThan(0);
  });

  it('adjusts flake count and class for light and heavy intensities', () => {
    appDataMock.seasonalEffectIntensity.set('light');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.snowfall.snow-light')).toBeTruthy();
    expect(element.querySelectorAll('.snowflake')).toHaveLength(20);

    appDataMock.seasonalEffectIntensity.set('heavy');
    fixture.detectChanges();
    expect(element.querySelector('.snowfall.snow-heavy')).toBeTruthy();
    expect(element.querySelectorAll('.snowflake')).toHaveLength(56);
  });

  it('removes the overlay when seasonal effects are disabled', () => {
    appDataMock.seasonalEffectsEnabled.set(false);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.snowfall')).toBeNull();
  });
});
