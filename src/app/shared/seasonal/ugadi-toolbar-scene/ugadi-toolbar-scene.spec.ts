import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../../core/app-data.service';
import { UgadiToolbarScene } from './ugadi-toolbar-scene';

describe('UgadiToolbarScene', () => {
  let fixture: ComponentFixture<UgadiToolbarScene>;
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
      imports: [UgadiToolbarScene],
      providers: [{ provide: AppDataService, useValue: appDataMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(UgadiToolbarScene);
    fixture.detectChanges();
  });

  it('renders the mango-leaf toran, golden flowers, moving yedulla bandi with human driver, village motifs, and pachadi pot without text', () => {
    const element = fixture.nativeElement as HTMLElement;
    const row = element.querySelector('.toolbar-ugadi-row');
    expect(row).toBeTruthy();
    expect(row?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('.ugadi-toran-cord')).toBeTruthy();
    expect(element.querySelectorAll('.toran-leaf').length).toBeGreaterThanOrEqual(12);
    expect(element.querySelectorAll('.toran-flower').length).toBeGreaterThan(0);
    expect(element.querySelector('.ugadi-procession')).toBeTruthy();
    expect(element.querySelector('[data-decoration="elephant"]')).toBeNull();
    expect(element.querySelector('[data-decoration="bullcart"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="cart-driver"]')).toBeTruthy();
    expect(element.querySelector('.cart-wheel')).toBeTruthy();
    expect(element.querySelectorAll('.trail-petal')).toHaveLength(4);
    expect(element.querySelectorAll('.ugadi-falling-petal').length).toBeGreaterThan(0);
    expect(element.querySelector('[data-decoration="kalash"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="ugadi-tree"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="panchanga-purohit"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="ugadi-muggu-artist"]')).toBeTruthy();
    expect(element.querySelectorAll('[data-decoration="koel-bird"]')).toHaveLength(2);
    expect(element.querySelector('[data-decoration="pachadi"]')).toBeTruthy();
    expect(element.querySelector('.ugadi-greeting')).toBeNull();
    expect(element.textContent?.trim()).toBe('');
  });

  it('applies light and heavy intensity classes', () => {
    appDataMock.seasonalEffectIntensity.set('light');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.toolbar-ugadi-row.intensity-light')).toBeTruthy();

    appDataMock.seasonalEffectIntensity.set('heavy');
    fixture.detectChanges();
    expect(element.querySelector('.toolbar-ugadi-row.intensity-heavy')).toBeTruthy();
  });

  it('hides the scene when seasonal effects are disabled and pauses when document is hidden', () => {
    const component = fixture.componentInstance;
    component.documentVisible.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-ugadi-row.paused')).toBeTruthy();

    appDataMock.seasonalEffectsEnabled.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-ugadi-row')).toBeNull();
  });
});
