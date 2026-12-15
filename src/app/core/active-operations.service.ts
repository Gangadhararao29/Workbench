import { Injectable, computed, signal } from '@angular/core';

/**
 * Tracks in-flight user or background operations across the app so automatic
 * service worker reloads do not interrupt active work unnecessarily.
 */
@Injectable({ providedIn: 'root' })
export class ActiveOperationsService {
  private nextToken = 1;
  private readonly activeTokens = signal<Map<number, string>>(new Map());

  readonly count = computed(() => this.activeTokens().size);
  readonly hasActive = computed(() => this.count() > 0);
  readonly activeLabels = computed(() => Array.from(this.activeTokens().values()));

  /**
   * Registers an active operation and returns an idempotent completion callback.
   */
  begin(label: string): () => void {
    const token = this.nextToken++;
    this.activeTokens.update((current) => {
      const next = new Map(current);
      next.set(token, label);
      return next;
    });

    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      this.activeTokens.update((current) => {
        if (!current.has(token)) return current;
        const next = new Map(current);
        next.delete(token);
        return next;
      });
    };
  }

  /**
   * Executes an async operation while keeping it registered as active.
   */
  async track<T>(label: string, work: () => Promise<T>): Promise<T> {
    const end = this.begin(label);
    try {
      return await work();
    } finally {
      end();
    }
  }
}
