import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../../core/app-data.service';
import { GaneshToolbarScene } from './ganesh-toolbar-scene';

describe('GaneshToolbarScene', () => {
  let fixture: ComponentFixture<GaneshToolbarScene>;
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
      imports: [GaneshToolbarScene],
      providers: [{ provide: AppDataService, useValue: appDataMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(GaneshToolbarScene);
    fixture.detectChanges();
  });

  it('renders the open Ganesh Radham pulled by Mooshika, fruit trees, and stationary facing elephants', () => {
    const element = fixture.nativeElement as HTMLElement;
    const row = element.querySelector('.toolbar-ganesh-row');
    expect(row).toBeTruthy();
    expect(row?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('[data-decoration="ganesh-radham"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="ganesh-idol"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="mooshika"]')).toBeTruthy();
    expect(element.querySelectorAll('.radham-wheel')).toHaveLength(2);
    expect(element.querySelector('[data-decoration="fruit-tree-left"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="fruit-tree-right"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="ganesh-elephant-left"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="ganesh-elephant-right"]')).toBeTruthy();
    expect(element.querySelector('.flower-marigold')).toBeTruthy();
    expect(element.querySelector('.flower-lotus')).toBeTruthy();
    expect(element.querySelector('.flower-jasmine')).toBeTruthy();
    expect(element.querySelector('.flower-hibiscus')).toBeTruthy();
    expect(element.querySelectorAll('.ganesh-petal').length).toBeGreaterThan(0);
    expect(element.querySelector('.ganesh-greeting')).toBeNull();
  });

  it('applies light and heavy intensity classes', () => {
    appDataMock.seasonalEffectIntensity.set('light');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.toolbar-ganesh-row.intensity-light')).toBeTruthy();

    appDataMock.seasonalEffectIntensity.set('heavy');
    fixture.detectChanges();
    expect(element.querySelector('.toolbar-ganesh-row.intensity-heavy')).toBeTruthy();
  });

  it('hides the scene when seasonal effects are disabled and pauses when document is hidden', () => {
    const component = fixture.componentInstance;
    component.documentVisible.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-ganesh-row.paused')).toBeTruthy();

    appDataMock.seasonalEffectsEnabled.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-ganesh-row')).toBeNull();
  });
});
