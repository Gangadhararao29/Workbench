import { describe, it, expect } from 'vitest';
import {
  TOOL_GROUPS,
  toolLabelFor,
  isValidToolType,
  findToolDefinition,
  getAllTools,
  matchesToolSearch,
  getToolSearchSnippet,
  defaultConfigFor,
  hasSidebarOptions,
  isSidebarOpenByDefault,
  supportsMultipleTabs,
} from './tool-registry';

describe('tool-registry', () => {
  it('should have predefined tool groups', () => {
    expect(TOOL_GROUPS.length).toBeGreaterThan(0);
  });

  it('toolLabelFor returns correct label for existing tool', () => {
    expect(toolLabelFor('json-formatter')).toBe('Formatter');
    expect(toolLabelFor('csharp-to-typescript')).toBe('C# → TypeScript');
    expect(toolLabelFor('json-to-csv')).toBe('JSON ↔ CSV');
    expect(toolLabelFor('json-to-sql')).toBe('JSON → SQL');
    expect(toolLabelFor('sql-to-json')).toBe('SQL → JSON');
  });

  it('toolLabelFor falls back to toolType if unknown', () => {
    expect(toolLabelFor('custom-unknown-tool')).toBe('custom-unknown-tool');
  });

  it('isValidToolType correctly identifies valid and invalid tool types', () => {
    expect(isValidToolType('json-formatter')).toBe(true);
    expect(isValidToolType('json-to-sql')).toBe(true);
    expect(isValidToolType('sql-formatter')).toBe(true);
    expect(isValidToolType('sql-to-json')).toBe(true);
    expect(isValidToolType('csharp-to-typescript')).toBe(true);
    expect(isValidToolType('other-tools')).toBe(true);
    expect(isValidToolType('documentation-hub')).toBe(false);
    expect(isValidToolType('non-existent-tool')).toBe(false);
    expect(isValidToolType('')).toBe(false);
  });

  it('findToolDefinition returns tool and group definitions for valid tool type', () => {
    const res = findToolDefinition('json-formatter');
    expect(res).not.toBeNull();
    expect(res?.tool.type).toBe('json-formatter');
    expect(res?.group.id).toBe('json');

    const otherRes = findToolDefinition('other-tools');
    expect(otherRes).not.toBeNull();
    expect(otherRes?.tool.type).toBe('other-tools');
    expect(otherRes?.group.id).toBe('references');
  });

  it('findToolDefinition returns null for invalid tool type', () => {
    expect(findToolDefinition('documentation-hub')).toBeNull();
    const res = findToolDefinition('unknown-tool');
    expect(res).toBeNull();
  });

  it('organizes tools into the 7 short groups and merges EF Core into C# / .NET', () => {
    expect(TOOL_GROUPS.map((g) => g.id)).toEqual([
      'json',
      'sql',
      'dotnet',
      'api',
      'frontend',
      'general',
      'references',
    ]);

    const dotnetGroup = TOOL_GROUPS.find((group) => group.id === 'dotnet');
    const dotnetTypes = dotnetGroup?.tools.map((tool) => tool.type) ?? [];
    expect(dotnetTypes).toContain('ef-migrations');
    expect(isValidToolType('ef-configuration')).toBe(false);
    expect(isValidToolType('sql-query-builder')).toBe(false);
    expect(isValidToolType('csv-to-json')).toBe(false);
    expect(isValidToolType('ef-linq')).toBe(false);
    expect(isValidToolType('linq-assistant')).toBe(false);
    expect(isValidToolType('nuget-helper')).toBe(false);
    expect(isValidToolType('ef-dbcontext-generator')).toBe(false);
    expect(isValidToolType('developer-references')).toBe(false);
    expect(isValidToolType('datetime-converter')).toBe(false);

    expect(findToolDefinition('js-playground')?.group.id).toBe('frontend');
    expect(findToolDefinition('json-to-sql')?.group.id).toBe('json');
    expect(findToolDefinition('sql-to-json')?.group.id).toBe('sql');
    expect(findToolDefinition('regex-library')?.group.id).toBe('references');
    expect(findToolDefinition('terminal')?.group.id).toBe('references');
    expect(findToolDefinition('ef-cheatsheet')?.group.id).toBe('references');
    expect(toolLabelFor('terminal')).toBe('CLI Cheatsheet');
    expect(toolLabelFor('ef-cheatsheet')).toBe('EF Core Cheatsheet');
    expect(toolLabelFor('timestamp-converter')).toBe('Date / Time Converter');
  });

  it('defaultConfigFor returns empty objects for migrated tool groups', () => {
    expect(defaultConfigFor('json-formatter')).toEqual({});
    expect(defaultConfigFor('sql-formatter')).toEqual({});
    expect(defaultConfigFor('csharp-formatter')).toEqual({});
    expect(defaultConfigFor('sql-to-csharp')).toEqual({});
    expect(defaultConfigFor('ef-migrations')).toEqual({});
    const unknownDefaults = defaultConfigFor('unknown-tool');
    expect(unknownDefaults).toEqual({});
  });

  it('hasSidebarOptions and isSidebarOpenByDefault correctly reflect tool definition', () => {
    expect(hasSidebarOptions('sql-formatter')).toBe(true);
    expect(isSidebarOpenByDefault('sql-formatter')).toBe(true);

    expect(hasSidebarOptions('json-to-csv')).toBe(true);
    expect(isSidebarOpenByDefault('json-to-csv')).toBe(true);

    expect(hasSidebarOptions('regex-tester')).toBe(true);
    expect(isSidebarOpenByDefault('regex-tester')).toBe(false);

    expect(hasSidebarOptions('guid-generator')).toBe(false);
    expect(isSidebarOpenByDefault('guid-generator')).toBe(false);
  });

  it('supportsMultipleTabs defaults to true and respects false in tool definition', () => {
    expect(supportsMultipleTabs('http-request-builder')).toBe(false);
    expect(supportsMultipleTabs('json-formatter')).toBe(true);
    expect(supportsMultipleTabs('unknown-tool')).toBe(true);
  });

  describe('matchesToolSearch', () => {
    const allTools = getAllTools();

    it('returns all tools when search query is empty or whitespace', () => {
      const tool = allTools.find((t) => t.type === 'curl-converter')!;
      expect(matchesToolSearch(tool, '')).toBe(true);
      expect(matchesToolSearch(tool, '   ')).toBe(true);
    });

    it('finds all tools that accept or work with curl when searching "curl"', () => {
      const matchingTypes = allTools
        .filter((tool) => matchesToolSearch(tool, 'curl'))
        .map((t) => t.type);

      // Should include cURL converter, HTTP request builder, OpenAPI inspector, and Terminal
      expect(matchingTypes).toContain('curl-converter');
      expect(matchingTypes).toContain('http-request-builder');
      expect(matchingTypes).toContain('openapi-inspector');
      expect(matchingTypes).toContain('terminal');

      // Should NOT include tools that have nothing to do with curl
      expect(matchingTypes).not.toContain('guid-generator');
      expect(matchingTypes).not.toContain('json-formatter');
      expect(matchingTypes).not.toContain('csharp-formatter');
    });

    it('matches tools by keywords', () => {
      const postmanMatch = allTools.filter((t) => matchesToolSearch(t, 'postman'));
      expect(postmanMatch.map((t) => t.type)).toContain('http-request-builder');

      const swaggerMatch = allTools.filter((t) => matchesToolSearch(t, 'swagger'));
      expect(swaggerMatch.map((t) => t.type)).toContain('openapi-inspector');

      const uuidMatch = allTools.filter((t) => matchesToolSearch(t, 'uuid'));
      expect(uuidMatch.map((t) => t.type)).toContain('guid-generator');

      const epochMatch = allTools.filter((t) => matchesToolSearch(t, 'epoch'));
      expect(epochMatch.map((t) => t.type)).toContain('timestamp-converter');
    });

    it('matches tools by description words', () => {
      const ssmsMatch = allTools.filter((t) => matchesToolSearch(t, 'ssms'));
      expect(ssmsMatch.map((t) => t.type)).toContain('sql-generator');

      const claimsMatch = allTools.filter((t) => matchesToolSearch(t, 'claims'));
      expect(claimsMatch.map((t) => t.type)).toContain('jwt-inspector');
    });

    it('supports multi-term search queries', () => {
      const curlConvertMatch = allTools.filter((t) => matchesToolSearch(t, 'curl convert'));
      expect(curlConvertMatch.map((t) => t.type)).toContain('curl-converter');
      expect(curlConvertMatch.map((t) => t.type)).not.toContain('terminal');

      const sqlFormatMatch = allTools.filter((t) => matchesToolSearch(t, 'sql format'));
      expect(sqlFormatMatch.map((t) => t.type)).toContain('sql-formatter');
    });

    it('matches tools by group label when provided', () => {
      const tool = allTools.find((t) => t.type === 'guid-generator')!;
      expect(matchesToolSearch(tool, 'general', 'General')).toBe(true);
    });
  });

  describe('getToolSearchSnippet', () => {
    it('returns tool description when search query is empty', () => {
      const tool = getAllTools().find((t) => t.type === 'curl-converter')!;
      expect(getToolSearchSnippet(tool, '')).toBe(tool.description);
    });

    it('provides matched keyword hint when matched via keyword', () => {
      const tool = getAllTools().find((t) => t.type === 'http-request-builder')!;
      const snippet = getToolSearchSnippet(tool, 'curl');
      expect(snippet.toLowerCase()).toContain('curl');
    });
  });
});
