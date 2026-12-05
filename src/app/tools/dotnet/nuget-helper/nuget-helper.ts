import { Component, Input, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { BrowserLimitationBanner } from '../../../shared/browser-limitation-banner/browser-limitation-banner';
import { copyWithKeySignal, copyWithSignal } from '../../../shared/browser-utils';
import {
  NUGET_CATALOG,
  parseCsprojPackages,
  type NugetCategory,
  type NugetPackageEntry,
} from '../../../core/references/nuget-catalog';

@Component({
  selector: 'app-nuget-helper',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, BrowserLimitationBanner],
  templateUrl: './nuget-helper.html',
  styleUrls: ['./nuget-helper.css'],
})
export class NugetHelper {
  @Input({ required: true }) instanceId!: string;

  readonly categories: NugetCategory[] = [
    'All',
    'EF Core',
    'Validation & Mapping',
    'API & OpenAPI',
    'Logging & Observability',
    'Testing',
    'Resilience & Caching',
  ];

  searchQuery = signal('');
  activeCategory = signal<NugetCategory>('All');
  targetFramework = signal<'net8' | 'net9' | 'net10'>('net9');
  selectedIds = signal<Set<string>>(new Set(['Microsoft.EntityFrameworkCore', 'FluentValidation.DependencyInjectionExtensions']));
  csprojInput = signal('');
  copiedKey = signal<string | null>(null);
  copiedBundle = signal(false);

  filteredPackages = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cat = this.activeCategory();
    return NUGET_CATALOG.filter((pkg) => {
      if (cat !== 'All' && pkg.category !== cat) return false;
      if (!q) return true;
      return (
        pkg.id.toLowerCase().includes(q) ||
        pkg.description.toLowerCase().includes(q) ||
        pkg.tags.some((t) => t.includes(q))
      );
    });
  });

  selectedCliScript = computed(() => {
    const tfm = this.targetFramework();
    const selected = NUGET_CATALOG.filter((p) => this.selectedIds().has(p.id));
    if (selected.length === 0) return '# Select one or more packages below to generate commands';
    return selected.map((p) => `dotnet add package ${p.id} --version ${p.versions[tfm]}`).join('\n');
  });

  selectedXmlRefs = computed(() => {
    const tfm = this.targetFramework();
    const selected = NUGET_CATALOG.filter((p) => this.selectedIds().has(p.id));
    if (selected.length === 0) return '<!-- Select packages below -->';
    const refs = selected
      .map((p) => `  <PackageReference Include="${p.id}" Version="${p.versions[tfm]}" />`)
      .join('\n');
    return `<ItemGroup>\n${refs}\n</ItemGroup>`;
  });

  parsedCsproj = computed(() => parseCsprojPackages(this.csprojInput()));

  versionFor(pkg: NugetPackageEntry): string {
    return pkg.versions[this.targetFramework()];
  }

  toggleSelected(id: string): void {
    this.selectedIds.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  copyCommand(pkg: NugetPackageEntry): void {
    copyWithKeySignal(
      `dotnet add package ${pkg.id} --version ${this.versionFor(pkg)}`,
      pkg.id,
      this.copiedKey,
      1500,
    );
  }

  copyText(text: string): void {
    copyWithSignal(text, this.copiedBundle, 1500);
  }
}

