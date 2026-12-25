import { Component, HostListener, computed, inject, input, signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../../core/app-data.service';

export type FestivalEffectTheme =
  | 'ugadi'
  | 'holi'
  | 'ganesh-chaturthi'
  | 'navratri'
  | 'diwali';

export interface FestivalParticle {
  id: number;
  left: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  rotation: number;
  opacity: number;
  colorIndex: number;
}

const MAX_PARTICLES = 40;

const PALETTES: Record<FestivalEffectTheme, readonly string[]> = {
  ugadi: ['#f59e0b', '#fbbf24', '#16a34a', '#fde047', '#fb923c'],
  holi: ['#ec4899', '#8b5cf6', '#06b6d4', '#f59e0b', '#22c55e', '#f43f5e'],
  'ganesh-chaturthi': ['#f97316', '#facc15', '#dc2626', '#fbbf24', '#fb7185'],
  navratri: ['#e11d48', '#f59e0b', '#8b5cf6', '#06b6d4', '#facc15'],
  diwali: ['#fde047', '#f59e0b', '#fb923c', '#fff7d6', '#fb7185'],
};

@Component({
  selector: 'app-festival-effect',
  standalone: true,
  templateUrl: './festival-effect.html',
  styleUrl: './festival-effect.css',
})
export class FestivalEffect {
  readonly appData = inject(AppDataService);
  readonly theme = input.required<FestivalEffectTheme>();
  readonly documentVisible = signal(
    typeof document === 'undefined' || document.visibilityState === 'visible',
  );

  private readonly particles: readonly FestivalParticle[] = this.createParticles();

  readonly visibleParticles = computed(() =>
    this.particles.slice(0, this.visibleCount(this.appData.seasonalEffectIntensity())),
  );

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    this.documentVisible.set(
      typeof document === 'undefined' || document.visibilityState === 'visible',
    );
  }

  visibleCount(intensity: SeasonalEffectIntensity): number {
    if (intensity === 'light') return 14;
    if (intensity === 'heavy') return MAX_PARTICLES;
    return 24;
  }

  particleStyle(particle: FestivalParticle): Record<string, string> {
    const palette = PALETTES[this.theme()];
    const color = palette[particle.colorIndex % palette.length];
    return {
      '--p-left': `${particle.left.toFixed(2)}%`,
      '--p-size': `${particle.size.toFixed(2)}px`,
      '--p-duration': `${particle.duration.toFixed(2)}s`,
      '--p-delay': `${particle.delay.toFixed(2)}s`,
      '--p-drift': `${particle.drift.toFixed(2)}px`,
      '--p-rotation': `${particle.rotation.toFixed(1)}deg`,
      '--p-opacity': particle.opacity.toFixed(2),
      '--p-color': color,
    };
  }

  private createParticles(): FestivalParticle[] {
    const items: FestivalParticle[] = [];
    for (let id = 0; id < MAX_PARTICLES; id++) {
      const baseLeft = ((id + 0.5) / MAX_PARTICLES) * 100;
      const left = Math.min(98, Math.max(2, baseLeft + this.random(-3.5, 3.5)));
      const duration = this.random(9.5, 16.5);
      items.push({
        id,
        left,
        size: this.random(5, 10),
        duration,
        delay: -this.random(0, duration),
        drift: this.random(-48, 48),
        rotation: this.random(-180, 180),
        opacity: this.random(0.42, 0.8),
        colorIndex: id,
      });
    }
    return items;
  }

  private random(min: number, max: number): number {
    return min + Math.random() * (max - min);
  }
}
