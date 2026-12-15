import { DOCUMENT, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANALYTICS_ENVIRONMENT,
  AnalyticsEnvironment,
  FIREBASE_ANALYTICS_LOADER,
  FirebaseAnalyticsLoader,
  FirebaseAnalyticsModules,
  GoogleAnalyticsService,
} from './google-analytics.service';

describe('GoogleAnalyticsService', () => {
  let routerEvents: Subject<unknown>;
  let mockDocument: {
    title: string;
    defaultView: { location: { href: string } };
  };
  let mockApp: { name: string; options: Record<string, unknown> };
  let mockAnalyticsInstance: { app: unknown };
  let getAppsMock: ReturnType<typeof vi.fn>;
  let initializeAppMock: ReturnType<typeof vi.fn>;
  let getAnalyticsMock: ReturnType<typeof vi.fn>;
  let initializeAnalyticsMock: ReturnType<typeof vi.fn>;
  let isSupportedMock: ReturnType<typeof vi.fn>;
  let logEventMock: ReturnType<typeof vi.fn>;
  let loaderMock: ReturnType<typeof vi.fn<FirebaseAnalyticsLoader>>;

  const validProdEnv: AnalyticsEnvironment = {
    production: true,
    firebase: {
      apiKey: 'real-api-key',
      authDomain: 'work-bench2.firebaseapp.com',
      projectId: 'work-bench2',
      storageBucket: 'work-bench2.firebasestorage.app',
      messagingSenderId: '791613647383',
      appId: '1:791613647383:web:4129aefd44a4fc72514a52',
      measurementId: 'G-9MRWR2WZVM',
    },
  };

  function setupService(options?: {
    env?: AnalyticsEnvironment;
    platformId?: string;
    loader?: () => Promise<FirebaseAnalyticsModules>;
  }): GoogleAnalyticsService {
    TestBed.configureTestingModule({
      providers: [
        GoogleAnalyticsService,
        { provide: Router, useValue: { events: routerEvents.asObservable() } },
        { provide: DOCUMENT, useValue: mockDocument },
        { provide: PLATFORM_ID, useValue: options?.platformId ?? 'browser' },
        { provide: ANALYTICS_ENVIRONMENT, useValue: options?.env ?? validProdEnv },
        { provide: FIREBASE_ANALYTICS_LOADER, useValue: options?.loader ?? loaderMock },
      ],
    });
    return TestBed.inject(GoogleAnalyticsService);
  }

  beforeEach(() => {
    routerEvents = new Subject<unknown>();
    mockDocument = {
      title: 'Workbench',
      defaultView: { location: { href: 'https://work-bench2.web.app/tools/json-formatter?tab=1' } },
    };
    mockApp = { name: '[DEFAULT]', options: { projectId: 'work-bench2' } };
    mockAnalyticsInstance = { app: mockApp };

    getAppsMock = vi.fn(() => []);
    initializeAppMock = vi.fn(() => mockApp);
    getAnalyticsMock = vi.fn(() => mockAnalyticsInstance);
    initializeAnalyticsMock = vi.fn(() => mockAnalyticsInstance);
    isSupportedMock = vi.fn(async () => true);
    logEventMock = vi.fn();
    loaderMock = vi.fn(async () => ({
      appModule: {
        getApps: getAppsMock as unknown as FirebaseAnalyticsModules['appModule']['getApps'],
        initializeApp: initializeAppMock as unknown as FirebaseAnalyticsModules['appModule']['initializeApp'],
      },
      analyticsModule: {
        getAnalytics: getAnalyticsMock as unknown as FirebaseAnalyticsModules['analyticsModule']['getAnalytics'],
        initializeAnalytics:
          initializeAnalyticsMock as unknown as FirebaseAnalyticsModules['analyticsModule']['initializeAnalytics'],
        isSupported: isSupportedMock as unknown as FirebaseAnalyticsModules['analyticsModule']['isSupported'],
        logEvent: logEventMock as unknown as FirebaseAnalyticsModules['analyticsModule']['logEvent'],
      },
    }));
  });

  it('does not load Firebase Analytics in non-production environments', async () => {
    const service = setupService({
      env: { ...validProdEnv, production: false },
    });
    await service.ready;

    routerEvents.next(new NavigationEnd(1, '/tools/json-formatter', '/tools/json-formatter'));
    service.trackEvent('tool_used', { tool: 'json-formatter' });

    expect(loaderMock).not.toHaveBeenCalled();
    expect(logEventMock).not.toHaveBeenCalled();
  });

  it('does not load Firebase Analytics on server platforms or with placeholder config', async () => {
    const serverService = setupService({ platformId: 'server' });
    await serverService.ready;
    expect(loaderMock).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    const dummyService = setupService({
      env: {
        production: true,
        firebase: { ...validProdEnv.firebase!, apiKey: 'DUMMY_KEY' },
      },
    });
    await dummyService.ready;
    expect(loaderMock).not.toHaveBeenCalled();
  });

  it('initializes Firebase Analytics, flushes queued navigations, and logs subsequent events', async () => {
    let resolveLoader!: (value: FirebaseAnalyticsModules) => void;
    const deferredLoader = vi.fn(
      () =>
        new Promise<FirebaseAnalyticsModules>((resolve) => {
          resolveLoader = resolve;
        }),
    );

    const service = setupService({ loader: deferredLoader });

    // Navigation fires before Firebase Analytics finishes loading
    routerEvents.next(
      new NavigationEnd(1, '/tools/json-formatter?foo=1#bar', '/tools/json-formatter?foo=1#bar'),
    );
    expect(logEventMock).not.toHaveBeenCalled();

    resolveLoader(await loaderMock());
    await service.ready;

    expect(initializeAppMock).toHaveBeenCalledWith(validProdEnv.firebase);
    expect(initializeAnalyticsMock).toHaveBeenCalledWith(mockApp, {
      config: { send_page_view: false },
    });
    expect(logEventMock).toHaveBeenCalledTimes(1);
    expect(logEventMock).toHaveBeenCalledWith(mockAnalyticsInstance, 'page_view', {
      page_path: '/tools/json-formatter',
      page_title: 'Workbench',
      page_location: 'https://work-bench2.web.app/tools/json-formatter?tab=1',
    });

    mockDocument.defaultView.location.href = 'https://work-bench2.web.app/';
    routerEvents.next(new NavigationEnd(2, '/', '/'));
    service.trackEvent('feedback_submitted', { type: 'bug' });

    expect(logEventMock).toHaveBeenCalledTimes(3);
    expect(logEventMock).toHaveBeenNthCalledWith(2, mockAnalyticsInstance, 'page_view', {
      page_path: '/',
      page_title: 'Workbench',
      page_location: 'https://work-bench2.web.app/',
    });
    expect(logEventMock).toHaveBeenNthCalledWith(3, mockAnalyticsInstance, 'feedback_submitted', {
      type: 'bug',
    });
  });

  it('reuses an existing [DEFAULT] Firebase app and falls back to getAnalytics if already initialized', async () => {
    getAppsMock.mockReturnValue([mockApp]);
    initializeAnalyticsMock.mockImplementation(() => {
      throw new Error('analytics/already-initialized');
    });

    const service = setupService();
    await service.ready;

    expect(initializeAppMock).not.toHaveBeenCalled();
    expect(getAnalyticsMock).toHaveBeenCalledWith(mockApp);

    routerEvents.next(new NavigationEnd(1, '/', '/'));
    expect(logEventMock).toHaveBeenCalledOnce();
  });

  it('disables tracking cleanly when Analytics is unsupported or initialization fails', async () => {
    isSupportedMock.mockResolvedValue(false);
    const service = setupService();

    routerEvents.next(new NavigationEnd(1, '/', '/'));
    await service.ready;

    expect(initializeAnalyticsMock).not.toHaveBeenCalled();
    expect(logEventMock).not.toHaveBeenCalled();

    service.trackEvent('after_unsupported');
    expect(logEventMock).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failingLoader = vi.fn(async () => {
      throw new Error('network failure');
    });
    const failingService = setupService({ loader: failingLoader });
    routerEvents.next(new NavigationEnd(1, '/', '/'));
    await failingService.ready;

    expect(warnSpy).toHaveBeenCalled();
    expect(logEventMock).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
