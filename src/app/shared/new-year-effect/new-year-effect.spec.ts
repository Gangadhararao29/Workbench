import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../core/app-data.service';
import { NewYearEffect } from './new-year-effect';

describe('NewYearEffect', () => {
  let fixture: ComponentFixture<NewYearEffect>;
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
      imports: [NewYearEffect],
      providers: [{ provide: AppDataService, useValue: appDataMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(NewYearEffect);
    fixture.detectChanges();
  });

  it('renders the normal New Year 2027 celebration overlay with fireworks, stars, confetti, and horizon landmarks', () => {
    const element = fixture.nativeElement as HTMLElement;
    const sky = element.querySelector('.new-year-sky');
    expect(sky).toBeTruthy();
    expect(sky?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('.midnight-atmosphere')).toBeTruthy();
    expect(element.querySelector('.ny-horizon-landmarks')).toBeTruthy();
    expect(element.querySelector('.horizon-left')).toBeTruthy();
    expect(element.querySelector('.horizon-right')).toBeTruthy();
    expect(element.querySelectorAll('.firework-burst')).toHaveLength(6);
    expect(element.querySelectorAll('.midnight-star')).toHaveLength(18);
    expect(element.querySelectorAll('.confetti-piece')).toHaveLength(16);
  });

  it('positions fireworks around the outer areas of the viewport', () => {
    const component = fixture.componentInstance;
    for (const burst of component.fireworks) {
      const inOuterHorizontal = burst.left <= 20 || burst.left >= 80;
      const inOuterVertical = burst.top <= 18 || burst.top >= 78;
      expect(inOuterHorizontal || inOuterVertical).toBe(true);
    }
  });

  it('adjusts firework, star, and confetti counts for light and heavy intensities', () => {
    appDataMock.seasonalEffectIntensity.set('light');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.new-year-sky.ny-light')).toBeTruthy();
    expect(element.querySelectorAll('.firework-burst')).toHaveLength(3);
    expect(element.querySelectorAll('.midnight-star')).toHaveLength(10);
    expect(element.querySelectorAll('.confetti-piece')).toHaveLength(8);

    appDataMock.seasonalEffectIntensity.set('heavy');
    fixture.detectChanges();
    expect(element.querySelector('.new-year-sky.ny-heavy')).toBeTruthy();
    expect(element.querySelectorAll('.firework-burst')).toHaveLength(9);
    expect(element.querySelectorAll('.midnight-star')).toHaveLength(26);
    expect(element.querySelectorAll('.confetti-piece')).toHaveLength(24);
  });

  it('removes the overlay when seasonal effects are disabled', () => {
    appDataMock.seasonalEffectsEnabled.set(false);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.new-year-sky')).toBeNull();
  });

  it('pauses animations when document visibility changes to hidden', () => {
    const component = fixture.componentInstance;
    component.documentVisible.set(false);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.new-year-sky.paused')).toBeTruthy();

    component.documentVisible.set(true);
    fixture.detectChanges();
    expect(element.querySelector('.new-year-sky.paused')).toBeNull();
  });
});
