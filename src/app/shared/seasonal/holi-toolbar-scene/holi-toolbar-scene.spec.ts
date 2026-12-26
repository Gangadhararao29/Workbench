import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../../core/app-data.service';
import { HoliToolbarScene } from './holi-toolbar-scene';

describe('HoliToolbarScene', () => {
  let fixture: ComponentFixture<HoliToolbarScene>;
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
      imports: [HoliToolbarScene],
      providers: [{ provide: AppDataService, useValue: appDataMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(HoliToolbarScene);
    fixture.detectChanges();
  });

  it('renders the moving pichkari, expanding spray clouds, dispersing dots, and gulal bowls', () => {
    const element = fixture.nativeElement as HTMLElement;
    const row = element.querySelector('.toolbar-holi-row');
    expect(row).toBeTruthy();
    expect(row?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('.holi-pichkari-runner')).toBeTruthy();
    expect(element.querySelector('[data-decoration="pichkari"]')).toBeTruthy();
    expect(element.querySelectorAll('.spray-cloud')).toHaveLength(3);
    expect(element.querySelectorAll('.spray-dot')).toHaveLength(6);
    expect(element.querySelectorAll('[data-decoration="gulal-bowls"]')).toHaveLength(2);
    expect(element.querySelectorAll('[data-decoration="holi-balloon"]')).toHaveLength(3);
    expect(element.querySelector('[data-decoration="dhol-drummer"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="holi-dancer-left"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="holi-dancer-right"]')).toBeTruthy();
    expect(element.textContent?.trim()).toBe('');
  });

  it('applies light and heavy intensity classes', () => {
    appDataMock.seasonalEffectIntensity.set('light');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.toolbar-holi-row.intensity-light')).toBeTruthy();

    appDataMock.seasonalEffectIntensity.set('heavy');
    fixture.detectChanges();
    expect(element.querySelector('.toolbar-holi-row.intensity-heavy')).toBeTruthy();
  });

  it('hides the scene when seasonal effects are disabled and pauses when document is hidden', () => {
    const component = fixture.componentInstance;
    component.documentVisible.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-holi-row.paused')).toBeTruthy();

    appDataMock.seasonalEffectsEnabled.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-holi-row')).toBeNull();
  });
});
