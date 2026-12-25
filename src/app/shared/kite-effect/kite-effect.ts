import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../core/app-data.service';

export type KiteLayer = 'far' | 'mid' | 'near';

export interface KitePalette {
  primary: string;
  secondary: string;
  accent: string;
  tail: string;
}

export interface KiteItem {
  id: number;
  startLeft: number;
  startTop: number;
  size: number;
  duration: number;
  delay: number;
  driftX: number;
  driftY: number;
  sway: number;
  baseTilt: number;
  opacity: number;
  layer: KiteLayer;
  palette: KitePalette;
}

export interface FestiveParticle {
  id: number;
  left: number;
  top: number;
  size: number;
  duration: number;
  delay: number;
  driftX: number;
  driftY: number;
  opacity: number;
  color: string;
}

const KITE_PALETTES: readonly KitePalette[] = [
  { primary: '#f59e0b', secondary: '#dc2626', accent: '#fef08a', tail: '#ef4444' }, // Marigold & Kumkum
  { primary: '#0d9488', secondary: '#eab308', accent: '#ccfbf1', tail: '#f59e0b' }, // Peacock Teal & Gold
  { primary: '#e11d48', secondary: '#fbbf24', accent: '#ffe4e6', tail: '#fb923c' }, // Crimson & Turmeric
  { primary: '#16a34a', secondary: '#f97316', accent: '#dcfce7', tail: '#facc15' }, // Paddy Green & Saffron
  { primary: '#0284c7', secondary: '#f43f5e', accent: '#e0f2fe', tail: '#eab308' }, // Sky Blue & Rose
  { primary: '#c026d3', secondary: '#facc15', accent: '#fae8ff', tail: '#fb7185' }, // Magenta & Gold
];

const PARTICLE_COLORS: readonly string[] = [
  '#f59e0b', // marigold
  '#fbbf24', // turmeric gold
  '#fb7185', // soft crimson petal
  '#2dd4bf', // teal glint
  '#86efac', // fresh leaf tint
];

const MAX_KITES = 14;
const MAX_PARTICLES = 18;

@Component({
  selector: 'app-kite-effect',
  standalone: true,
  templateUrl: './kite-effect.html',
  styleUrl: './kite-effect.css',
})
export class KiteEffect {
  readonly appData = inject(AppDataService);
  readonly documentVisible = signal(this.isDocumentCurrentlyVisible());
  readonly kites: readonly KiteItem[] = this.createKites();
  readonly particles: readonly FestiveParticle[] = this.createParticles();

  readonly visibleKites = computed(() =>
    this.kites.slice(0, this.visibleKiteCount(this.appData.seasonalEffectIntensity())),
  );

  readonly visibleParticles = computed(() =>
    this.particles.slice(0, this.visibleParticleCount(this.appData.seasonalEffectIntensity())),
  );

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    this.documentVisible.set(this.isDocumentCurrentlyVisible());
  }

  private isDocumentCurrentlyVisible(): boolean {
    return typeof document === 'undefined' || document.visibilityState === 'visible';
  }

  private createKites(): KiteItem[] {
    const items: KiteItem[] = [];
    for (let id = 0; id < MAX_KITES; id++) {
      const layer = this.layerForIndex(id);
      const startLeft = this.seededRange(id, 1, 8, 86);
      const startTop = this.seededRange(id, 2, 8, 72);
      const size = this.sizeForLayer(layer, id);
      const duration = this.durationForLayer(layer, id);
      const delay = -this.seededRange(id, 3, 0, duration);
      const goingRight = id % 2 === 0;
      const driftX = goingRight
        ? this.seededRange(id, 4, 18, 34)
        : -this.seededRange(id, 4, 18, 34);
      const driftY = this.seededRange(id, 5, -18, 12);
      const baseTilt = goingRight
        ? this.seededRange(id, 6, 8, 22)
        : -this.seededRange(id, 6, 8, 22);
      const sway = this.seededRange(id, 7, 5, 11);

      items.push({
        id,
        startLeft,
        startTop,
        size,
        duration,
        delay,
        driftX,
        driftY,
        sway,
        baseTilt,
        opacity: this.opacityForLayer(layer, id),
        layer,
        palette: KITE_PALETTES[id % KITE_PALETTES.length],
      });
    }
    return items;
  }

  private createParticles(): FestiveParticle[] {
    const items: FestiveParticle[] = [];
    for (let id = 0; id < MAX_PARTICLES; id++) {
      const duration = this.seededRange(id + 20, 1, 14, 24);
      items.push({
        id,
        left: this.seededRange(id + 20, 2, 3, 96),
        top: this.seededRange(id + 20, 3, 12, 88),
        size: this.seededRange(id + 20, 4, 3, 5.5),
        duration,
        delay: -this.seededRange(id + 20, 5, 0, duration),
        driftX: this.seededRange(id + 20, 6, -42, 48),
        driftY: this.seededRange(id + 20, 7, -56, -18),
        opacity: this.seededRange(id + 20, 8, 0.22, 0.48),
        color: PARTICLE_COLORS[id % PARTICLE_COLORS.length],
      });
    }
    return items;
  }

  /** Deterministic pseudo-random helper so layout is stable and reproducible across renders/tests. */
  private seededRange(seed: number, channel: number, min: number, max: number): number {
    const x = Math.sin((seed + 1) * 12.9898 + channel * 78.233) * 43758.5453;
    const frac = x - Math.floor(x);
    return min + frac * (max - min);
  }

  private layerForIndex(id: number): KiteLayer {
    const mod = id % 3;
    if (mod === 0) return 'far';
    if (mod === 1) return 'mid';
    return 'near';
  }

  private sizeForLayer(layer: KiteLayer, id: number): number {
    if (layer === 'far') return this.seededRange(id, 9, 20, 26);
    if (layer === 'mid') return this.seededRange(id, 9, 28, 36);
    return this.seededRange(id, 9, 36, 46);
  }

  private durationForLayer(layer: KiteLayer, id: number): number {
    if (layer === 'far') return this.seededRange(id, 10, 26, 36);
    if (layer === 'mid') return this.seededRange(id, 10, 19, 27);
    return this.seededRange(id, 10, 15, 22);
  }

  private opacityForLayer(layer: KiteLayer, id: number): number {
    if (layer === 'far') return this.seededRange(id, 11, 0.24, 0.36);
    if (layer === 'mid') return this.seededRange(id, 11, 0.36, 0.5);
    return this.seededRange(id, 11, 0.44, 0.58);
  }

  visibleKiteCount(intensity: SeasonalEffectIntensity): number {
    if (intensity === 'light') return 5;
    if (intensity === 'heavy') return MAX_KITES;
    return 9;
  }

  visibleParticleCount(intensity: SeasonalEffectIntensity): number {
    if (intensity === 'light') return 6;
    if (intensity === 'heavy') return MAX_PARTICLES;
    return 12;
  }

  kiteStyle(kite: KiteItem): Record<string, string> {
    return {
      '--kite-left': `${kite.startLeft.toFixed(2)}%`,
      '--kite-top': `${kite.startTop.toFixed(2)}%`,
      '--kite-size': `${kite.size.toFixed(1)}px`,
      '--kite-duration': `${kite.duration.toFixed(2)}s`,
      '--kite-delay': `${kite.delay.toFixed(2)}s`,
      '--kite-drift-x': `${kite.driftX.toFixed(2)}vw`,
      '--kite-drift-y': `${kite.driftY.toFixed(2)}vh`,
      '--kite-tilt': `${kite.baseTilt.toFixed(1)}deg`,
      '--kite-sway': `${kite.sway.toFixed(1)}deg`,
      '--kite-opacity': kite.opacity.toFixed(2),
      '--kite-primary': kite.palette.primary,
      '--kite-secondary': kite.palette.secondary,
      '--kite-accent': kite.palette.accent,
      '--kite-tail': kite.palette.tail,
    };
  }

  particleStyle(particle: FestiveParticle): Record<string, string> {
    return {
      '--particle-left': `${particle.left.toFixed(2)}%`,
      '--particle-top': `${particle.top.toFixed(2)}%`,
      '--particle-size': `${particle.size.toFixed(1)}px`,
      '--particle-duration': `${particle.duration.toFixed(2)}s`,
      '--particle-delay': `${particle.delay.toFixed(2)}s`,
      '--particle-drift-x': `${particle.driftX.toFixed(1)}px`,
      '--particle-drift-y': `${particle.driftY.toFixed(1)}px`,
      '--particle-opacity': particle.opacity.toFixed(2),
      '--particle-color': particle.color,
    };
  }
}
