import { TestBed } from '@angular/core/testing';
import { Router, ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree } from '@angular/router';
import { toolTypeGuard } from './tool-type.guard';

describe('toolTypeGuard', () => {
  const mockRouter = {
    parseUrl: (url: string) => ({ toString: () => url } as unknown as UrlTree),
    createUrlTree: (commands: string[], extras?: { queryParams?: Record<string, string> }) =>
      ({
        toString: () => {
          const base = commands.join('/');
          const qs = extras?.queryParams
            ? '?' + new URLSearchParams(extras.queryParams).toString()
            : '';
          return `${base}${qs}`;
        },
      }) as unknown as UrlTree,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: mockRouter }
      ]
    });
  });

  it('allows navigation for valid tool type', () => {
    const route = {
      paramMap: {
        get: (key: string) => (key === 'toolType' ? 'json-formatter' : null)
      }
    } as unknown as ActivatedRouteSnapshot;

    const result = TestBed.runInInjectionContext(() =>
      toolTypeGuard(route, {} as RouterStateSnapshot)
    );
    expect(result).toBe(true);
  });

  it('redirects to / for invalid tool type', () => {
    const route = {
      paramMap: {
        get: (key: string) => (key === 'toolType' ? 'non-existent-tool' : null)
      }
    } as unknown as ActivatedRouteSnapshot;

    const result = TestBed.runInInjectionContext(() =>
      toolTypeGuard(route, {} as RouterStateSnapshot)
    );
    expect(result.toString()).toBe('/');
  });

  it('redirects to / when toolType parameter is missing', () => {
    const route = {
      paramMap: {
        get: () => null
      }
    } as unknown as ActivatedRouteSnapshot;

    const result = TestBed.runInInjectionContext(() =>
      toolTypeGuard(route, {} as RouterStateSnapshot)
    );
    expect(result.toString()).toBe('/');
  });

  it('redirects legacy aliased tool routes to their target tool', () => {
    const route = {
      paramMap: {
        get: (key: string) => (key === 'toolType' ? 'sql-query-builder' : null),
      },
    } as unknown as ActivatedRouteSnapshot;

    const result = TestBed.runInInjectionContext(() =>
      toolTypeGuard(route, {} as RouterStateSnapshot),
    );
    expect(result.toString()).toBe('/tools/sql-formatter');
  });

  it('redirects legacy csv-to-json route to json-to-csv with mode=csv-to-json', () => {
    const route = {
      paramMap: {
        get: (key: string) => (key === 'toolType' ? 'csv-to-json' : null),
      },
    } as unknown as ActivatedRouteSnapshot;

    const result = TestBed.runInInjectionContext(() =>
      toolTypeGuard(route, {} as RouterStateSnapshot),
    );
    expect(result.toString()).toBe('/tools/json-to-csv?mode=csv-to-json');
  });
});

