import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { REGEX_PATTERN_LIBRARY } from '../../../core/references/regex-patterns';
import { RegexLibrary } from './regex-library';

describe('RegexLibrary', () => {
  let fixture: ComponentFixture<RegexLibrary>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RegexLibrary],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(RegexLibrary);
    fixture.componentRef.setInput('instanceId', 'regex-library-test');
    fixture.detectChanges();
  });

  it('filters by query, category, and VS Code compatibility', () => {
    const component = fixture.componentInstance;
    component.search.set('token');
    expect(component.filtered().length).toBeGreaterThan(0);

    component.category.set('Identity & Auth');
    component.vsCodeOnly.set(true);
    expect(
      component.filtered().every(
        (entry) => entry.category === 'Identity & Auth' && entry.vsCodeSupported,
      ),
    ).toBe(true);
  });

  it('shows an empty state and resets all filters', () => {
    const component = fixture.componentInstance;
    component.search.set('no-such-pattern');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.empty-state')).not.toBeNull();
    component.category.set('.NET');
    component.vsCodeOnly.set(true);
    component.resetFilters();

    expect(component.search()).toBe('');
    expect(component.category()).toBe('All');
    expect(component.vsCodeOnly()).toBe(false);
    expect(component.filtered()).toHaveLength(REGEX_PATTERN_LIBRARY.length);
  });

  it('keeps every pattern valid and its examples consistent with the expression', () => {
    for (const entry of REGEX_PATTERN_LIBRARY) {
      const regex = new RegExp(entry.pattern, entry.flags);
      expect(regex.test(entry.sampleMatch)).toBe(true);

      for (const sample of entry.sampleNonMatch ?? []) {
        expect(regex.test(sample)).toBe(false);
      }
    }
  });
});
