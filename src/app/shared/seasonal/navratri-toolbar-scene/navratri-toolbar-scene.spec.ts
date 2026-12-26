import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../../core/app-data.service';
import { NavratriToolbarScene } from './navratri-toolbar-scene';

describe('NavratriToolbarScene', () => {
  let fixture: ComponentFixture<NavratriToolbarScene>;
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
      imports: [NavratriToolbarScene],
      providers: [{ provide: AppDataService, useValue: appDataMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(NavratriToolbarScene);
    fixture.detectChanges();
  });

  it('renders Durga Devi on tiger procession with sweets, flowers, deepas, and bunting', () => {
    const element = fixture.nativeElement as HTMLElement;
    const row = element.querySelector('.toolbar-navratri-row');
    expect(row).toBeTruthy();
    expect(row?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('[data-decoration="durga-tiger"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="durga-devi"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="tiger"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="sweets-thali"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="flower-bowl"]')).toBeTruthy();
    expect(element.querySelectorAll('[data-decoration="deepa"]')).toHaveLength(4);
    expect(element.querySelector('[data-decoration="dandiya-dancers"]')).toBeTruthy();
    expect(element.querySelectorAll('.navratri-petal').length).toBeGreaterThan(0);
    expect(element.textContent?.trim()).toBe('');
  });

  it('applies light and heavy intensity classes', () => {
    appDataMock.seasonalEffectIntensity.set('light');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.toolbar-navratri-row.intensity-light')).toBeTruthy();

    appDataMock.seasonalEffectIntensity.set('heavy');
    fixture.detectChanges();
    expect(element.querySelector('.toolbar-navratri-row.intensity-heavy')).toBeTruthy();
  });

  it('hides the scene when seasonal effects are disabled and pauses when document is hidden', () => {
    const component = fixture.componentInstance;
    component.documentVisible.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-navratri-row.paused')).toBeTruthy();

    appDataMock.seasonalEffectsEnabled.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-navratri-row')).toBeNull();
  });
});
