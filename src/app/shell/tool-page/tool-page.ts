import {
  Component,
  DestroyRef,
  OnInit,
  OnDestroy,
  computed,
  effect,
  signal,
  inject,
  Type,
  untracked,
} from '@angular/core';
import { CommonModule, NgComponentOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { InstanceService, ToolInstance } from '../../core/tool/tool-instance';
import {
  findToolDefinition,
  getToolComponent,
  loadToolComponent,
  supportsMultipleTabs,
  toolLabelFor,
} from '../../core/tool/tool-registry';

@Component({
  selector: 'app-tool-page',
  standalone: true,
  imports: [CommonModule, NgComponentOutlet, MatIconModule, MatButtonModule, MatTooltipModule],
  templateUrl: './tool-page.html',
  styleUrls: ['./tool-page.css'],
})
export class ToolPage implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  public instanceService = inject(InstanceService);

  toolType = signal<string>('');
  groupId = signal<string>('general');
  private loadedComponents = signal<Record<string, Type<any>>>({});
  failedComponents = signal<Record<string, boolean>>({});
  private lastSelectedByTool = new Map<string, string>();
  private initializingType: string | null = null;

  scopedInstances = computed(() =>
    this.instanceService.instances().filter((i) => i.toolType === this.toolType()),
  );

  selectedInstance = computed<ToolInstance | null>(() => {
    const active = this.instanceService.activeInstance();
    const list = this.scopedInstances();
    if (active && list.some((i) => i.id === active.id)) {
      return active;
    }
    return list[0] ?? null;
  });

  currentToolDef = computed(() => {
    const type = this.toolType();
    return type ? findToolDefinition(type) : null;
  });

  supportsMultipleTabs = computed(() => {
    const type = this.toolType();
    return type ? supportsMultipleTabs(type) : true;
  });

  constructor() {
    effect(() => {
      const instances = this.instanceService.instances();
      const activeType = this.toolType();
      const types = new Set<string>();
      for (const inst of instances) {
        types.add(inst.toolType);
      }
      if (activeType) {
        types.add(activeType);
      }

      untracked(() => {
        for (const type of types) {
          void this.ensureToolLoaded(type);
        }
      });
    });
    effect(() => {
      const active = this.instanceService.activeInstance();
      if (active) {
        this.lastSelectedByTool.set(active.toolType, active.id);
      }
    });
  }

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const type = params.get('toolType') || '';
        this.activateToolRoute(type);
      });

    // WorkbenchRouteReuseStrategy reattaches ToolPage without emitting paramMap
    // when returning to the same toolType from Home, so sync on NavigationEnd as well.
    this.router?.events
      ?.pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        const cleanUrl = (event.urlAfterRedirects || event.url || '').split('?')[0].split('#')[0];
        const match = cleanUrl.match(/^\/tools\/([^/]+)/);
        if (!match) return;
        const type = this.route.snapshot?.paramMap?.get('toolType') || decodeURIComponent(match[1]);
        this.activateToolRoute(type);
      });
  }

  private activateToolRoute(type: string): void {
    this.toolType.set(type);

    const def = findToolDefinition(type);
    if (def) {
      this.groupId.set(def.group.id);
    }
    void this.ensureToolLoaded(type);
    void this.initializeTool(type);
  }

  private async initializeTool(type: string): Promise<void> {
    if (!type || this.initializingType === type) return;
    this.initializingType = type;
    try {
      await this.instanceService.ready;
      if (this.toolType() !== type) return;

      const existing = this.scopedInstances();
      if (existing.length === 0) {
        this.instanceService.open(type, this.groupId());
      } else {
        const active = this.instanceService.activeInstance();
        if (!active || !existing.some((instance) => instance.id === active.id)) {
          const rememberedId = this.lastSelectedByTool.get(type);
          const target = existing.find((instance) => instance.id === rememberedId) ?? existing[0];
          this.instanceService.select(target.id);
        }
      }
    } finally {
      if (this.initializingType === type) {
        this.initializingType = null;
      }
    }
  }

  async ensureToolLoaded(type: string): Promise<void> {
    if (!type) return;
    const syncComp = getToolComponent(type);
    if (syncComp) {
      if (!this.loadedComponents()[type]) {
        this.loadedComponents.update((map) => ({ ...map, [type]: syncComp }));
      }
      return;
    }

    try {
      const comp = await loadToolComponent(type);
      if (comp) {
        this.loadedComponents.update((map) => ({ ...map, [type]: comp }));
        this.failedComponents.update((map) => {
          if (!map[type]) return map;
          const next = { ...map };
          delete next[type];
          return next;
        });
      }
    } catch {
      this.failedComponents.update((map) => ({ ...map, [type]: true }));
    }
  }

  retryLoad(type: string): void {
    this.failedComponents.update((map) => {
      const next = { ...map };
      delete next[type];
      return next;
    });
    void this.ensureToolLoaded(type);
  }

  ngOnDestroy(): void {
    const currentUrl = this.router.url || '';
    if (!currentUrl.startsWith('/tools/')) {
      this.instanceService.goHome();
    }
  }

  getToolComponent(type: string): Type<any> | undefined {
    return this.loadedComponents()[type] ?? getToolComponent(type);
  }

  getToolLabel(type: string): string {
    return toolLabelFor(type);
  }

  selectInstance(id: string): void {
    this.instanceService.select(id);
  }

  addInstance(): void {
    if (!this.supportsMultipleTabs()) return;
    this.instanceService.open(this.toolType(), this.groupId());
  }

  cloneInstance(): void {
    if (!this.supportsMultipleTabs()) return;
    const current = this.selectedInstance();
    if (!current) return;
    this.instanceService.clone(current.id);
  }

  closeInstance(id: string, event: MouseEvent): void {
    event.stopPropagation();
    this.instanceService.close(id);
    const remaining = this.scopedInstances();
    if (remaining.length === 0) {
      this.router.navigate(['/']);
    } else {
      const active = this.instanceService.activeInstance();
      if (!active || !remaining.some((i) => i.id === active.id)) {
        this.instanceService.select(remaining[remaining.length - 1].id);
      }
    }
  }
}
