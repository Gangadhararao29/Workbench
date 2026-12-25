import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { AppDataService, type SeasonalEffectIntensity } from '../../core/app-data.service';

export type SnowflakeLayer = 'far' | 'mid' | 'near';

export interface Snowflake {
  id: number;
  left: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  driftMid: number;
  opacity: number;
  rotation: number;
  layer: SnowflakeLayer;
  crystal: boolean;
}

const MAX_FLAKES = 56;

@Component({
  selector: 'app-snow-effect',
  standalone: true,
  templateUrl: './snow-effect.html',
  styleUrl: './snow-effect.css',
})
export class SnowEffect {
  readonly appData = inject(AppDataService);
  readonly documentVisible = signal(true);
  readonly flakes: readonly Snowflake[] = this.createFlakes();

  readonly visibleFlakes = computed(() =>
    this.flakes.slice(0, this.visibleCount(this.appData.seasonalEffectIntensity())),
  );

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    this.documentVisible.set(document.visibilityState === 'visible');
  }

  private createFlakes(): Snowflake[] {
    const flakes: Snowflake[] = [];
    for (let id = 0; id < MAX_FLAKES; id++) {
      // Distribute evenly across viewport width with subtle jitter to avoid clumping
      const baseLeft = ((id + 0.5) / MAX_FLAKES) * 100;
      const jitter = this.random(-4, 4);
      const left = Math.min(99, Math.max(1, baseLeft + jitter));

      const layer = this.layerForIndex(id);
      const isCrystal = layer !== 'far' && id % 5 === 0;
      const size = this.sizeForLayer(layer, isCrystal);
      const duration = this.durationForLayer(layer);
      const drift = this.random(-70, 70);

      flakes.push({
        id,
        left,
        size,
        duration,
        delay: -this.random(0, duration),
        drift,
        driftMid: drift * -0.45,
        opacity: this.opacityForLayer(layer),
        rotation: this.random(-180, 180),
        layer,
        crystal: isCrystal,
      });
    }
    return flakes;
  }

  private layerForIndex(id: number): SnowflakeLayer {
    const mod = id % 10;
    if (mod < 4) return 'far';
    if (mod < 8) return 'mid';
    return 'near';
  }

  private sizeForLayer(layer: SnowflakeLayer, crystal: boolean): number {
    if (crystal) return layer === 'near' ? this.random(11, 16) : this.random(8.5, 12);
    if (layer === 'far') return this.random(2.4, 4.4);
    if (layer === 'mid') return this.random(3.8, 6.4);
    return this.random(5.4, 8.6);
  }

  private durationForLayer(layer: SnowflakeLayer): number {
    if (layer === 'far') return this.random(18, 28);
    if (layer === 'mid') return this.random(12, 19);
    return this.random(8.5, 13.5);
  }

  private opacityForLayer(layer: SnowflakeLayer): number {
    if (layer === 'far') return this.random(0.28, 0.5);
    if (layer === 'mid') return this.random(0.48, 0.74);
    return this.random(0.68, 0.92);
  }

  private random(min: number, max: number): number {
    return min + Math.random() * (max - min);
  }

  visibleCount(intensity: SeasonalEffectIntensity): number {
    if (intensity === 'light') return 20;
    if (intensity === 'heavy') return MAX_FLAKES;
    return 36;
  }

  flakeStyle(flake: Snowflake): Record<string, string> {
    return {
      '--snow-left': `${flake.left.toFixed(2)}%`,
      '--snow-size': `${flake.size.toFixed(2)}px`,
      '--snow-duration': `${flake.duration.toFixed(2)}s`,
      '--snow-delay': `${flake.delay.toFixed(2)}s`,
      '--snow-drift': `${flake.drift.toFixed(2)}px`,
      '--snow-drift-mid': `${flake.driftMid.toFixed(2)}px`,
      '--snow-opacity': flake.opacity.toFixed(2),
      '--snow-rotation': `${flake.rotation.toFixed(2)}deg`,
    };
  }
}
