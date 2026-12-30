import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../../core/app-data.service';
import { NewYearToolbarScene } from './new-year-toolbar-scene';

describe('NewYearToolbarScene', () => {
  let fixture: ComponentFixture<NewYearToolbarScene>;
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
      imports: [NewYearToolbarScene],
      providers: [{ provide: AppDataService, useValue: appDataMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(NewYearToolbarScene);
    fixture.detectChanges();
  });

  it('renders the global skyline landmarks, harbour reflections, fireworks bursts, and stars without text', () => {
    const element = fixture.nativeElement as HTMLElement;
    const row = element.querySelector('.toolbar-new-year-row');
    expect(row).toBeTruthy();
    expect(row?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('.toolbar-skyline')).toBeTruthy();
    expect(element.querySelector('[data-landmark="times-square"]')).toBeTruthy();
    expect(element.querySelector('.ny-crystal-ball')).toBeTruthy();
    expect(element.querySelector('[data-landmark="big-ben"]')).toBeTruthy();
    expect(element.querySelector('.clock-face')).toBeTruthy();
    expect(element.querySelector('[data-landmark="eiffel-tower"]')).toBeTruthy();
    expect(element.querySelector('[data-landmark="sydney-bridge"]')).toBeTruthy();
    expect(element.querySelector('[data-landmark="sydney-opera"]')).toBeTruthy();
    expect(element.querySelector('[data-landmark="celebration-ship"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="celebrator-left"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="celebrator-right"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="celebration-parade"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="balloon-trail"]')).toBeTruthy();
    expect(element.querySelector('.ny-harbour-water')).toBeTruthy();
    expect(element.querySelectorAll('.water-reflection')).toHaveLength(4);
    expect(element.querySelectorAll('.ny-toolbar-firework')).toHaveLength(3);
    expect(element.querySelectorAll('.ny-toolbar-star')).toHaveLength(10);
    expect(element.querySelector('.ny-festoon-lights')).toBeTruthy();
    expect(element.querySelectorAll('.ny-lamp-post')).toHaveLength(3);
    expect(element.querySelector('.ny-year-accent')).toBeNull();
    expect(element.textContent?.trim()).toBe('');
  });

  it('applies light and heavy intensity classes', () => {
    appDataMock.seasonalEffectIntensity.set('light');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.toolbar-new-year-row.intensity-light')).toBeTruthy();

    appDataMock.seasonalEffectIntensity.set('heavy');
    fixture.detectChanges();
    expect(element.querySelector('.toolbar-new-year-row.intensity-heavy')).toBeTruthy();
  });

  it('hides the toolbar scene when seasonal effects are disabled', () => {
    appDataMock.seasonalEffectsEnabled.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-new-year-row')).toBeNull();
  });

  it('pauses animations when document visibility changes to hidden', () => {
    const component = fixture.componentInstance;
    component.documentVisible.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-new-year-row.paused')).toBeTruthy();

    component.documentVisible.set(true);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-new-year-row.paused')).toBeNull();
  });
});
