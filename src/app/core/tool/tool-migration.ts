import type { ToolStateSnapshot } from './tool-state';

export interface ToolMigrationResult {
  toolType: string;
  redirectQueryParams?: Record<string, string>;
  state?: ToolStateSnapshot;
  label?: string;
}

export interface ToolAliasRule {
  targetToolType: string;
  redirectQueryParams?: Record<string, string>;
  migrateState?: (state: ToolStateSnapshot) => ToolStateSnapshot;
}

const TOOL_ALIASES: Record<string, ToolAliasRule> = {
  // Legacy / retired query builder migrates any generated SQL into SQL Formatter
  'sql-query-builder': {
    targetToolType: 'sql-formatter',
    migrateState: (state) => {
      const generated =
        typeof state.output?.['document'] === 'string' && state.output['document'].trim()
          ? state.output['document']
          : '';
      if (!generated) return state;
      return {
        input: { document: generated },
        output: { document: '' },
        options: {},
      };
    },
  },
  'json-diff': {
    targetToolType: 'diff',
    redirectQueryParams: { mode: 'json' },
    migrateState: (state) => ({
      input: {
        jsonLeft: state.input?.['left'] ?? '',
        jsonRight: state.input?.['right'] ?? '',
      },
      output: {},
      options: {
        mode: 'json',
        jsonViewMode: state.options?.['viewMode'] ?? 'visual',
        renderSideBySide: state.options?.['renderSideBySide'] ?? true,
      },
    }),
  },
  'script-runner': {
    targetToolType: 'js-playground',
  },
  'csv-to-json': {
    targetToolType: 'json-to-csv',
    redirectQueryParams: { mode: 'csv-to-json' },
    migrateState: (state) => ({
      input: {
        document: state.input?.['csvInput'] ?? state.input?.['document'] ?? '',
        activePreset: '',
      },
      output: { document: '', errorMessage: '' },
      options: {
        mode: 'csv-to-json',
        delimiter: state.options?.['delimiter'] ?? ',',
        hasHeader: state.options?.['hasHeader'] ?? true,
        inferTypes: state.options?.['inferTypes'] ?? true,
        trimFields: state.options?.['trimFields'] ?? false,
      },
    }),
  },
};

export function registerToolAlias(oldToolType: string, rule: ToolAliasRule): void {
  TOOL_ALIASES[oldToolType] = rule;
}

export function resolveToolMigration(
  toolType: string,
  state?: ToolStateSnapshot,
): ToolMigrationResult {
  const rule = TOOL_ALIASES[toolType];
  if (!rule) {
    return { toolType, state };
  }

  return {
    toolType: rule.targetToolType,
    redirectQueryParams: rule.redirectQueryParams,
    state: state && rule.migrateState ? rule.migrateState(state) : state,
  };
}

export function getToolRouteRedirect(
  toolType: string,
): { targetToolType: string; queryParams?: Record<string, string> } | null {
  const rule = TOOL_ALIASES[toolType];
  if (!rule) return null;
  return {
    targetToolType: rule.targetToolType,
    queryParams: rule.redirectQueryParams,
  };
}
