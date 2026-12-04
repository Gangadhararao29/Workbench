import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChangelogComponent, CHANGELOG_RELEASES } from './changelog';

describe('ChangelogComponent', () => {
  let component: ChangelogComponent;
  let fixture: ComponentFixture<ChangelogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChangelogComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ChangelogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create and render all releases by default', () => {
    expect(component).toBeTruthy();
    expect(component.selectedCategory()).toBe('All');
    expect(component.filteredReleases().length).toBe(CHANGELOG_RELEASES.length);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelectorAll('.release-item').length).toBe(CHANGELOG_RELEASES.length);
  });

  it('filters releases and entries by selected category', () => {
    component.setCategory('Fixed');
    fixture.detectChanges();

    const filtered = component.filteredReleases();
    expect(filtered.length).toBeGreaterThan(0);
    for (const release of filtered) {
      expect(release.entries.every((entry) => entry.category === 'Fixed')).toBe(true);
    }

    const compiled = fixture.nativeElement as HTMLElement;
    const badges = Array.from(compiled.querySelectorAll('.entry-badge')).map((el) =>
      el.textContent?.trim(),
    );
    expect(badges.length).toBeGreaterThan(0);
    expect(badges.every((text) => text === 'Fixed')).toBe(true);
  });
});
