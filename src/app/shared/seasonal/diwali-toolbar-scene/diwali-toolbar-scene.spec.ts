import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../../core/app-data.service';
import { DiwaliToolbarScene } from './diwali-toolbar-scene';

describe('DiwaliToolbarScene', () => {
  let fixture: ComponentFixture<DiwaliToolbarScene>;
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
      imports: [DiwaliToolbarScene],
      providers: [{ provide: AppDataService, useValue: appDataMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(DiwaliToolbarScene);
    fixture.detectChanges();
  });

  it('renders deepas, LED light poles, string lights, fireworks crackers, kandils, and moving boochakram', () => {
    const element = fixture.nativeElement as HTMLElement;
    const row = element.querySelector('.toolbar-diwali-row');
    expect(row).toBeTruthy();
    expect(row?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelectorAll('[data-decoration="diya"]')).toHaveLength(6);
    expect(element.querySelectorAll('[data-decoration="light-pole"]')).toHaveLength(3);
    expect(element.querySelector('.diwali-led-strings')).toBeTruthy();
    expect(element.querySelectorAll('[data-decoration="cracker"]')).toHaveLength(3);
    expect(element.querySelectorAll('[data-decoration="kandil"]')).toHaveLength(2);
    expect(element.querySelectorAll('[data-decoration="rocket"]')).toHaveLength(2);
    expect(element.querySelector('[data-decoration="person-left"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="person-right"]')).toBeTruthy();
    expect(element.querySelector('[data-decoration="boochakram"]')).toBeTruthy();
    expect(element.querySelectorAll('.boochakram-spark')).toHaveLength(5);
  });

  it('applies light and heavy intensity classes', () => {
    appDataMock.seasonalEffectIntensity.set('light');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.toolbar-diwali-row.intensity-light')).toBeTruthy();

    appDataMock.seasonalEffectIntensity.set('heavy');
    fixture.detectChanges();
    expect(element.querySelector('.toolbar-diwali-row.intensity-heavy')).toBeTruthy();
  });

  it('hides the scene when seasonal effects are disabled and pauses when document is hidden', () => {
    const component = fixture.componentInstance;
    component.documentVisible.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-diwali-row.paused')).toBeTruthy();

    appDataMock.seasonalEffectsEnabled.set(false);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.toolbar-diwali-row')).toBeNull();
  });
});
