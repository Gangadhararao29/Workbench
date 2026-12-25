import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../core/app-data.service';

export interface FireworkBurst {
  id: number;
  left: number;
  top: number;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  primary: string;
  secondary: string;
  accent: string;
}

export interface MidnightStar {
  id: number;
  left: number;
  top: number;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
  color: string;
}

export interface ConfettiPiece {
  id: number;
  left: number;
  width: number;
  height: number;
  duration: number;
  delay: number;
  driftX: number;
  rotation: number;
  opacity: number;
  color: string;
  shape: 'ribbon' | 'diamond';
}

interface OuterSlot {
  left: number;
  top: number;
}

// Keep firework bursts mostly around the outer areas of the viewport so editor content stays clear.
const FIREWORK_SLOTS: readonly OuterSlot[] = [
  { left: 6, top: 14 },
  { left: 91, top: 18 },
  { left: 4, top: 54 },
  { left: 93, top: 56 },
  { left: 10, top: 82 },
  { left: 88, top: 80 },
  { left: 16, top: 11 },
  { left: 82, top: 12 },
  { left: 5, top: 34 },
];

const FIREWORK_PALETTES: readonly [string, string, string][] = [
  ['#f5d076', '#fff2c2', '#38bdf8'], // Gold, champagne, soft cyan
  ['#e5e7eb', '#f5d076', '#a78bfa'], // Silver, gold, violet
  ['#2dd4bf', '#fde68a', '#f8fafc'], // Teal, warm gold, white
  ['#fb7185', '#f5d076', '#e2e8f0'], // Coral, gold, silver
  ['#a78bfa', '#f8fafc', '#2dd4bf'], // Violet, white, teal
  ['#f5d076', '#fb7185', '#ffffff'], // Gold, coral, white
];

const STAR_COLORS: readonly string[] = [
  '#f5d076', // gold
  '#fff2c2', // champagne
  '#e2e8f0', // silver
  '#ffffff', // white
  '#5eead4', // subtle teal
  '#c4b5fd', // subtle violet
];

const CONFETTI_COLORS: readonly string[] = [
  '#f5d076', // gold
  '#fae3a5', // champagne
  '#cbd5e1', // silver
  '#f8fafc', // white
  '#2dd4bf', // teal accent
  '#a78bfa', // violet accent
  '#fb7185', // coral accent
];

const MAX_FIREWORKS = 9;
const MAX_STARS = 26;
const MAX_CONFETTI = 24;

@Component({
  selector: 'app-new-year-effect',
  standalone: true,
  templateUrl: './new-year-effect.html',
  styleUrl: './new-year-effect.css',
})
export class NewYearEffect {
  readonly appData = inject(AppDataService);
  readonly documentVisible = signal(this.isDocumentCurrentlyVisible());
  readonly fireworks: readonly FireworkBurst[] = this.createFireworks();
  readonly stars: readonly MidnightStar[] = this.createStars();
  readonly confetti: readonly ConfettiPiece[] = this.createConfetti();

  readonly visibleFireworks = computed(() =>
    this.fireworks.slice(0, this.visibleFireworkCount(this.appData.seasonalEffectIntensity())),
  );

  readonly visibleStars = computed(() =>
    this.stars.slice(0, this.visibleStarCount(this.appData.seasonalEffectIntensity())),
  );

  readonly visibleConfetti = computed(() =>
    this.confetti.slice(0, this.visibleConfettiCount(this.appData.seasonalEffectIntensity())),
  );

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    this.documentVisible.set(this.isDocumentCurrentlyVisible());
  }

  private isDocumentCurrentlyVisible(): boolean {
    return typeof document === 'undefined' || document.visibilityState === 'visible';
  }

  private createFireworks(): FireworkBurst[] {
    const items: FireworkBurst[] = [];
    for (let id = 0; id < MAX_FIREWORKS; id++) {
      const slot = FIREWORK_SLOTS[id % FIREWORK_SLOTS.length];
      const [primary, secondary, accent] = FIREWORK_PALETTES[id % FIREWORK_PALETTES.length];
      const duration = this.seededRange(id, 1, 7.5, 11.5);
      items.push({
        id,
        left: slot.left,
        top: slot.top,
        size: this.seededRange(id, 2, 74, 118),
        duration,
        delay: -this.seededRange(id, 3, 0, duration),
        opacity: this.seededRange(id, 4, 0.56, 0.78),
        primary,
        secondary,
        accent,
      });
    }
    return items;
  }

  private createStars(): MidnightStar[] {
    const items: MidnightStar[] = [];
    for (let id = 0; id < MAX_STARS; id++) {
      // Distribute stars mostly along the upper/outer frame of the viewport
      const onOuterEdge = id % 3 !== 0;
      const left = onOuterEdge
        ? id % 2 === 0
          ? this.seededRange(id + 30, 1, 2, 22)
          : this.seededRange(id + 30, 1, 78, 98)
        : this.seededRange(id + 30, 1, 12, 88);
      const top = onOuterEdge
        ? this.seededRange(id + 30, 2, 4, 90)
        : this.seededRange(id + 30, 2, 3, 22);
      const duration = this.seededRange(id + 30, 3, 4.2, 8.2);
      items.push({
        id,
        left,
        top,
        size: this.seededRange(id + 30, 4, 3, 6.5),
        duration,
        delay: -this.seededRange(id + 30, 5, 0, duration),
        opacity: this.seededRange(id + 30, 6, 0.35, 0.78),
        color: STAR_COLORS[id % STAR_COLORS.length],
      });
    }
    return items;
  }

  private createConfetti(): ConfettiPiece[] {
    const items: ConfettiPiece[] = [];
    for (let id = 0; id < MAX_CONFETTI; id++) {
      const duration = this.seededRange(id + 60, 1, 14, 24);
      const isDiamond = id % 3 === 0;
      // Bias confetti toward outer thirds while keeping a light sprinkle across the frame
      const edgeBand = id % 5;
      const left =
        edgeBand === 0 || edgeBand === 1
          ? this.seededRange(id + 60, 2, 2, 28)
          : edgeBand === 2 || edgeBand === 3
            ? this.seededRange(id + 60, 2, 72, 98)
            : this.seededRange(id + 60, 2, 30, 70);
      items.push({
        id,
        left,
        width: isDiamond ? 5 : this.seededRange(id + 60, 3, 3.5, 5.5),
        height: isDiamond ? 5 : this.seededRange(id + 60, 4, 7.5, 11.5),
        duration,
        delay: -this.seededRange(id + 60, 5, 0, duration),
        driftX: this.seededRange(id + 60, 6, -34, 34),
        rotation: this.seededRange(id + 60, 7, -35, 35),
        opacity: this.seededRange(id + 60, 8, 0.32, 0.62),
        color: CONFETTI_COLORS[id % CONFETTI_COLORS.length],
        shape: isDiamond ? 'diamond' : 'ribbon',
      });
    }
    return items;
  }

  /** Deterministic pseudo-random helper for stable, reproducible layouts. */
  private seededRange(seed: number, channel: number, min: number, max: number): number {
    const x = Math.sin((seed + 1) * 12.9898 + channel * 78.233) * 43758.5453;
    const frac = x - Math.floor(x);
    return min + frac * (max - min);
  }

  visibleFireworkCount(intensity: SeasonalEffectIntensity): number {
    if (intensity === 'light') return 3;
    if (intensity === 'heavy') return MAX_FIREWORKS;
    return 6;
  }

  visibleStarCount(intensity: SeasonalEffectIntensity): number {
    if (intensity === 'light') return 10;
    if (intensity === 'heavy') return MAX_STARS;
    return 18;
  }

  visibleConfettiCount(intensity: SeasonalEffectIntensity): number {
    if (intensity === 'light') return 8;
    if (intensity === 'heavy') return MAX_CONFETTI;
    return 16;
  }

  fireworkStyle(burst: FireworkBurst): Record<string, string> {
    return {
      '--fw-left': `${burst.left.toFixed(2)}%`,
      '--fw-top': `${burst.top.toFixed(2)}%`,
      '--fw-size': `${burst.size.toFixed(1)}px`,
      '--fw-duration': `${burst.duration.toFixed(2)}s`,
      '--fw-delay': `${burst.delay.toFixed(2)}s`,
      '--fw-opacity': burst.opacity.toFixed(2),
      '--fw-primary': burst.primary,
      '--fw-secondary': burst.secondary,
      '--fw-accent': burst.accent,
    };
  }

  starStyle(star: MidnightStar): Record<string, string> {
    return {
      '--star-left': `${star.left.toFixed(2)}%`,
      '--star-top': `${star.top.toFixed(2)}%`,
      '--star-size': `${star.size.toFixed(1)}px`,
      '--star-duration': `${star.duration.toFixed(2)}s`,
      '--star-delay': `${star.delay.toFixed(2)}s`,
      '--star-opacity': star.opacity.toFixed(2),
      '--star-color': star.color,
    };
  }

  confettiStyle(piece: ConfettiPiece): Record<string, string> {
    return {
      '--cf-left': `${piece.left.toFixed(2)}%`,
      '--cf-w': `${piece.width.toFixed(1)}px`,
      '--cf-h': `${piece.height.toFixed(1)}px`,
      '--cf-duration': `${piece.duration.toFixed(2)}s`,
      '--cf-delay': `${piece.delay.toFixed(2)}s`,
      '--cf-drift-x': `${piece.driftX.toFixed(1)}px`,
      '--cf-rot': `${piece.rotation.toFixed(1)}deg`,
      '--cf-opacity': piece.opacity.toFixed(2),
      '--cf-color': piece.color,
    };
  }
}
