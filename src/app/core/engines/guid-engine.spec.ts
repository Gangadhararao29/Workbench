import { describe, it, expect } from 'vitest';
import {
  generateGuids,
  generateUuidV7,
  formatGuids,
  applyGuidStyle,
  parseGuid,
  inspectGuid,
  parseMultipleGuids,
  NIL_UUID,
  MAX_UUID,
} from './guid-engine';

describe('guid-engine', () => {
  it('should generate the requested count of valid UUIDs', () => {
    const list = generateGuids(5);
    expect(list).toHaveLength(5);
    for (const id of list) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    }
  });

  it('should generate valid RFC 9562 UUID v7 values with version 7 and RFC variant', () => {
    const id = generateUuidV7();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    const inspected = inspectGuid(id);
    expect(inspected.isValid).toBe(true);
    expect(inspected.versionNumber).toBe(7);
    expect(inspected.timestampMs).not.toBeNull();
  });

  it('should generate nil and max UUIDs when requested', () => {
    expect(generateGuids(2, 'nil')).toEqual([NIL_UUID, NIL_UUID]);
    expect(generateGuids(2, 'max')).toEqual([MAX_UUID, MAX_UUID]);
  });

  it('should format guids as SQL IN clause', () => {
    const sample = ['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002'];
    const formatted = formatGuids(sample, 'sql', 'upper');
    expect(formatted).toContain(
      "IN (\n  '00000000-0000-0000-0000-000000000001',\n  '00000000-0000-0000-0000-000000000002'\n)",
    );
  });

  it('should format guids as C# array', () => {
    const sample = ['11111111-1111-1111-1111-111111111111'];
    const formatted = formatGuids(sample, 'csharp', 'lower');
    expect(formatted).toContain('Guid.Parse("11111111-1111-1111-1111-111111111111")');
  });

  it('rejects invalid values before embedding them in generated formats', () => {
    const injected = '"); Dangerous(); Guid.Parse("';

    expect(() => formatGuids([injected], 'csharp')).toThrow(/Invalid GUID at position 1/);
    expect(() => formatGuids([injected], 'sql')).toThrow(/Invalid GUID at position 1/);
    expect(() => applyGuidStyle(injected)).toThrow(/Invalid GUID format/);
  });

  it('should format guids as JSON', () => {
    const sample = ['22222222-2222-2222-2222-222222222222'];
    const formatted = formatGuids(sample, 'json', 'lower');
    const parsed = JSON.parse(formatted);
    expect(parsed).toEqual(sample);
  });

  it('should apply hyphens, casing, and wrappers consistently', () => {
    const id = 'd37e8ed8-a958-4175-8cf4-26b61f18e5ea';
    expect(applyGuidStyle(id, { casing: 'upper', hyphens: false, wrapper: 'braces' })).toBe(
      '{D37E8ED8A95841758CF426B61F18E5EA}',
    );
    expect(applyGuidStyle(id, { casing: 'lower', hyphens: true, wrapper: 'urn' })).toBe(
      'urn:uuid:d37e8ed8-a958-4175-8cf4-26b61f18e5ea',
    );
  });

  it('should parse and inspect GUIDs from braces, compact hex, URN, C#, and Base64', () => {
    const canonical = 'd37e8ed8-a958-4175-8cf4-26b61f18e5ea';
    const inspected = inspectGuid(canonical);
    expect(inspected.isValid).toBe(true);
    expect(inspected.versionNumber).toBe(4);
    expect(inspected.formats?.base64).toBeTruthy();

    expect(parseGuid(`{${canonical.toUpperCase()}}`)).toEqual({ isValid: true, canonical });
    expect(parseGuid(canonical.replace(/-/g, ''))).toEqual({ isValid: true, canonical });
    expect(parseGuid(`urn:uuid:${canonical}`)).toEqual({ isValid: true, canonical });
    expect(parseGuid(`Guid.Parse("${canonical}")`)).toEqual({ isValid: true, canonical });
    expect(parseGuid(inspected.formats!.base64)).toEqual({ isValid: true, canonical });
  });

  it('should parse multiple GUIDs from mixed formats such as SQL IN or JSON arrays', () => {
    const input = `IN (\n  '00000000-0000-0000-0000-000000000001',\n  '00000000-0000-0000-0000-000000000002'\n)`;
    const parsed = parseMultipleGuids(input);
    expect(parsed.guids).toEqual([
      '00000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000002',
    ]);
    expect(parsed.invalidTokens).toEqual([]);
  });
});
