import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../core/app-data.service';
import { KiteEffect } from './kite-effect';

describe('KiteEffect', () => {
  let fixture: ComponentFixture<KiteEffect>;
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
      imports: [KiteEffect],
      providers: [{ provide: AppDataService, useValue: appDataMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(KiteEffect);
    fixture.detectChanges();
  });

  it('renders the normal Sankranti kite overlay with layered kites and festive particles', () => {
    const element = fixture.nativeElement as HTMLElement;
    const sky = element.querySelector('.kite-sky');
    expect(sky).toBeTruthy();
    expect(sky?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelectorAll('.kite')).toHaveLength(9);
    expect(element.querySelectorAll('.festive-particle')).toHaveLength(12);
    expect(element.querySelectorAll('.kite-far').length).toBeGreaterThan(0);
    expect(element.querySelectorAll('.kite-mid').length).toBeGreaterThan(0);
    expect(element.querySelectorAll('.kite-near').length).toBeGreaterThan(0);
    expect(element.querySelectorAll('.kite-string').length).toBe(9);
  });

  it('adjusts kite and particle counts for light and heavy intensities', () => {
    appDataMock.seasonalEffectIntensity.set('light');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.kite-sky.kites-light')).toBeTruthy();
    expect(element.querySelectorAll('.kite')).toHaveLength(5);
    expect(element.querySelectorAll('.festive-particle')).toHaveLength(6);

    appDataMock.seasonalEffectIntensity.set('heavy');
    fixture.detectChanges();
    expect(element.querySelector('.kite-sky.kites-heavy')).toBeTruthy();
    expect(element.querySelectorAll('.kite')).toHaveLength(14);
    expect(element.querySelectorAll('.festive-particle')).toHaveLength(18);
  });

  it('removes the overlay when seasonal effects are disabled', () => {
    appDataMock.seasonalEffectsEnabled.set(false);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.kite-sky')).toBeNull();
  });

  it('pauses animations when document visibility changes to hidden', () => {
    const component = fixture.componentInstance;
    component.documentVisible.set(false);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.kite-sky.paused')).toBeTruthy();

    component.documentVisible.set(true);
    fixture.detectChanges();
    expect(element.querySelector('.kite-sky.paused')).toBeNull();
  });
});
