import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { inject, Injectable, InjectionToken, PLATFORM_ID } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import type { Analytics } from 'firebase/analytics';
import type { FirebaseOptions } from 'firebase/app';
import { filter } from 'rxjs';
import { environment } from '../../environments/environment';

export interface AnalyticsEnvironment {
  production: boolean;
  firebase?: FirebaseOptions & { measurementId?: string };
}

export interface FirebaseAnalyticsModules {
  appModule: Pick<typeof import('firebase/app'), 'getApps' | 'initializeApp'>;
  analyticsModule: Pick<
    typeof import('firebase/analytics'),
    'getAnalytics' | 'initializeAnalytics' | 'isSupported' | 'logEvent'
  >;
}

export type FirebaseAnalyticsLoader = () => Promise<FirebaseAnalyticsModules>;

export const ANALYTICS_ENVIRONMENT = new InjectionToken<AnalyticsEnvironment>(
  'ANALYTICS_ENVIRONMENT',
  {
    providedIn: 'root',
    factory: () => environment,
  },
);

export const FIREBASE_ANALYTICS_LOADER = new InjectionToken<FirebaseAnalyticsLoader>(
  'FIREBASE_ANALYTICS_LOADER',
  {
    providedIn: 'root',
    factory: () => async () => {
      const [appModule, analyticsModule] = await Promise.all([
        import('firebase/app'),
        import('firebase/analytics'),
      ]);
      return { appModule, analyticsModule };
    },
  },
);

interface PendingAnalyticsEvent {
  eventName: string;
  params?: Record<string, unknown>;
}

const MAX_PENDING_EVENTS = 50;

@Injectable({ providedIn: 'root' })
export class GoogleAnalyticsService {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly env = inject(ANALYTICS_ENVIRONMENT);
  private readonly loadFirebase = inject(FIREBASE_ANALYTICS_LOADER);

  private readonly pendingEvents: PendingAnalyticsEvent[] = [];
  private analyticsClient: {
    instance: Analytics;
    logEvent: FirebaseAnalyticsModules['analyticsModule']['logEvent'];
  } | null = null;
  private disabled = false;

  readonly ready: Promise<void>;

  constructor() {
    const fbConfig = this.env.firebase;
    if (!this.isBrowser || !this.env.production || !this.hasValidConfig(fbConfig)) {
      this.disabled = true;
      this.ready = Promise.resolve();
      return;
    }

    this.router?.events
      ?.pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        this.trackPageView(event.urlAfterRedirects || event.url);
      });

    this.ready = this.initAnalytics(fbConfig);
  }

  /** Logs a custom analytics event, queuing until Firebase Analytics finishes initializing. */
  trackEvent(eventName: string, params?: Record<string, unknown>): void {
    if (this.disabled || !eventName) return;

    if (this.analyticsClient) {
      this.analyticsClient.logEvent(this.analyticsClient.instance, eventName, params);
      return;
    }

    if (this.pendingEvents.length < MAX_PENDING_EVENTS) {
      this.pendingEvents.push({ eventName, params });
    }
  }

  private trackPageView(url: string): void {
    const pagePath = (url || '/').split(/[?#]/, 1)[0] || '/';
    const params: Record<string, unknown> = {
      page_path: pagePath,
      page_title: this.document.title || '',
    };
    const pageLocation = this.document.defaultView?.location?.href;
    if (pageLocation) {
      params['page_location'] = pageLocation;
    }
    this.trackEvent('page_view', params);
  }

  private hasValidConfig(
    fbConfig: AnalyticsEnvironment['firebase'],
  ): fbConfig is FirebaseOptions & { measurementId: string } {
    return Boolean(
      fbConfig &&
        fbConfig.apiKey &&
        !fbConfig.apiKey.includes('DUMMY') &&
        fbConfig.projectId &&
        !fbConfig.projectId.includes('placeholder') &&
        fbConfig.appId &&
        fbConfig.measurementId,
    );
  }

  private async initAnalytics(
    fbConfig: FirebaseOptions & { measurementId: string },
  ): Promise<void> {
    try {
      const { appModule, analyticsModule } = await this.loadFirebase();
      const supported = await analyticsModule.isSupported();
      if (!supported) {
        this.disabled = true;
        this.pendingEvents.length = 0;
        return;
      }

      const existingDefaultApp = appModule
        .getApps()
        .find((candidate) => candidate.name === '[DEFAULT]');
      const app = existingDefaultApp || appModule.initializeApp(fbConfig);

      let instance: Analytics;
      try {
        instance = analyticsModule.initializeAnalytics(app, {
          config: { send_page_view: false },
        });
      } catch {
        // Reuse an already-initialized analytics instance if one exists on the app.
        instance = analyticsModule.getAnalytics(app);
      }

      this.analyticsClient = {
        instance,
        logEvent: analyticsModule.logEvent,
      };

      const queued = this.pendingEvents.splice(0);
      for (const item of queued) {
        this.analyticsClient.logEvent(instance, item.eventName, item.params);
      }
    } catch (error) {
      this.disabled = true;
      this.pendingEvents.length = 0;
      if (typeof console !== 'undefined') {
        console.warn('[GoogleAnalyticsService] Failed to initialize Firebase Analytics:', error);
      }
    }
  }
}