import { load as loadYaml } from 'js-yaml';
import {
  inspectOpenApi,
  type OpenApiEndpoint,
  type OpenApiInspection,
  type OpenApiSchemaDetail,
} from './openapi-engine';

export type OpenApiChangeImpact = 'breaking' | 'non-breaking' | 'info';
export type OpenApiChangeKind = 'added' | 'removed' | 'modified';

export interface OpenApiDiffChange {
  id: string;
  category: 'info' | 'endpoint' | 'parameter' | 'requestBody' | 'response' | 'schema';
  kind: OpenApiChangeKind;
  impact: OpenApiChangeImpact;
  target: string;
  summary: string;
  details: string[];
}

export interface OpenApiDiffResult {
  baseTitle: string;
  baseVersion: string;
  targetTitle: string;
  targetVersion: string;
  changes: OpenApiDiffChange[];
  breakingCount: number;
  nonBreakingCount: number;
  infoCount: number;
  normalizedBaseJson: string;
  normalizedTargetJson: string;
}

function parseSpecToJsonString(raw: string): { normalizedJson: string; inspection: OpenApiInspection } {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('OpenAPI document is empty.');
  }

  let parsedObj: unknown;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    parsedObj = JSON.parse(trimmed);
  } else {
    parsedObj = loadYaml(trimmed);
  }

  if (!parsedObj || typeof parsedObj !== 'object' || Array.isArray(parsedObj)) {
    throw new Error('OpenAPI specification must be a JSON or YAML object.');
  }

  const normalizedJson = JSON.stringify(parsedObj, null, 2);
  const inspection = inspectOpenApi(normalizedJson);
  return { normalizedJson, inspection };
}

function endpointKey(ep: OpenApiEndpoint): string {
  return `${ep.method.toUpperCase()} ${ep.path}`;
}

function compareEndpoints(
  baseEp: OpenApiEndpoint,
  targetEp: OpenApiEndpoint,
  changes: OpenApiDiffChange[],
): void {
  const targetLabel = endpointKey(baseEp);

  if (!baseEp.deprecated && targetEp.deprecated) {
    changes.push({
      id: `ep-deprecated-${targetLabel}`,
      category: 'endpoint',
      kind: 'modified',
      impact: 'non-breaking',
      target: targetLabel,
      summary: 'Endpoint marked deprecated',
      details: ['deprecated: false -> true'],
    });
  }

  // Parameters comparison
  const baseParams = new Map(baseEp.parameters.map((p) => [`${p.in}:${p.name}`, p]));
  const targetParams = new Map(targetEp.parameters.map((p) => [`${p.in}:${p.name}`, p]));

  for (const [key, bp] of baseParams.entries()) {
    const tp = targetParams.get(key);
    if (!tp) {
      changes.push({
        id: `param-rem-${targetLabel}-${key}`,
        category: 'parameter',
        kind: 'removed',
        impact: 'breaking',
        target: `${targetLabel} (${bp.in}: ${bp.name})`,
        summary: `Removed ${bp.in} parameter "${bp.name}"`,
        details: [`Parameter "${bp.name}" (${bp.type ?? 'any'}) was removed`],
      });
    } else {
      const details: string[] = [];
      let impact: OpenApiChangeImpact = 'non-breaking';
      if (!bp.required && tp.required) {
        details.push('required: false -> true');
        impact = 'breaking';
      } else if (bp.required && !tp.required) {
        details.push('required: true -> false');
      }
      if ((bp.type ?? '') !== (tp.type ?? '')) {
        details.push(`type: ${bp.type ?? 'any'} -> ${tp.type ?? 'any'}`);
        impact = 'breaking';
      }
      if (details.length > 0) {
        changes.push({
          id: `param-mod-${targetLabel}-${key}`,
          category: 'parameter',
          kind: 'modified',
          impact,
          target: `${targetLabel} (${bp.in}: ${bp.name})`,
          summary: `Updated ${bp.in} parameter "${bp.name}"`,
          details,
        });
      }
    }
  }

  for (const [key, tp] of targetParams.entries()) {
    if (!baseParams.has(key)) {
      changes.push({
        id: `param-add-${targetLabel}-${key}`,
        category: 'parameter',
        kind: 'added',
        impact: tp.required ? 'breaking' : 'non-breaking',
        target: `${targetLabel} (${tp.in}: ${tp.name})`,
        summary: `Added ${tp.required ? 'required ' : 'optional '}${tp.in} parameter "${tp.name}"`,
        details: [`type: ${tp.type ?? 'string'}, required: ${tp.required}`],
      });
    }
  }

  // Request Body comparison
  if (!baseEp.requestBody && targetEp.requestBody) {
    changes.push({
      id: `req-add-${targetLabel}`,
      category: 'requestBody',
      kind: 'added',
      impact: targetEp.requestBody.required ? 'breaking' : 'non-breaking',
      target: targetLabel,
      summary: `Added ${targetEp.requestBody.required ? 'required ' : ''}request body`,
      details: [`Content types: ${targetEp.requestBody.contentTypes.join(', ') || 'none'}`],
    });
  } else if (baseEp.requestBody && !targetEp.requestBody) {
    changes.push({
      id: `req-rem-${targetLabel}`,
      category: 'requestBody',
      kind: 'removed',
      impact: 'breaking',
      target: targetLabel,
      summary: 'Removed request body',
      details: ['Clients sending a request body may break'],
    });
  } else if (baseEp.requestBody && targetEp.requestBody) {
    const details: string[] = [];
    let impact: OpenApiChangeImpact = 'non-breaking';
    if (!baseEp.requestBody.required && targetEp.requestBody.required) {
      details.push('required: false -> true');
      impact = 'breaking';
    }
    const baseTypes = new Set(baseEp.requestBody.contentTypes);
    const targetTypes = new Set(targetEp.requestBody.contentTypes);
    for (const ct of baseTypes) {
      if (!targetTypes.has(ct)) {
        details.push(`Removed content-type: ${ct}`);
        impact = 'breaking';
      }
    }
    for (const ct of targetTypes) {
      if (!baseTypes.has(ct)) {
        details.push(`Added content-type: ${ct}`);
      }
    }
    if (details.length > 0) {
      changes.push({
        id: `req-mod-${targetLabel}`,
        category: 'requestBody',
        kind: 'modified',
        impact,
        target: targetLabel,
        summary: 'Modified request body',
        details,
      });
    }
  }

  // Responses comparison
  const baseResps = new Map(baseEp.responses.map((r) => [r.statusCode, r]));
  const targetResps = new Map(targetEp.responses.map((r) => [r.statusCode, r]));
  for (const [code, br] of baseResps.entries()) {
    if (!targetResps.has(code)) {
      const is2xx = code.startsWith('2');
      changes.push({
        id: `resp-rem-${targetLabel}-${code}`,
        category: 'response',
        kind: 'removed',
        impact: is2xx ? 'breaking' : 'non-breaking',
        target: `${targetLabel} (${code})`,
        summary: `Removed ${code} response`,
        details: [br.description || `Status ${code} removed`],
      });
    }
  }
  for (const [code, tr] of targetResps.entries()) {
    if (!baseResps.has(code)) {
      changes.push({
        id: `resp-add-${targetLabel}-${code}`,
        category: 'response',
        kind: 'added',
        impact: 'non-breaking',
        target: `${targetLabel} (${code})`,
        summary: `Added ${code} response`,
        details: [tr.description || `Status ${code} added`],
      });
    }
  }
}

function compareSchemas(
  baseSchemas: OpenApiSchemaDetail[],
  targetSchemas: OpenApiSchemaDetail[],
  changes: OpenApiDiffChange[],
): void {
  const baseMap = new Map(baseSchemas.map((s) => [s.name, s]));
  const targetMap = new Map(targetSchemas.map((s) => [s.name, s]));

  for (const [name, bs] of baseMap.entries()) {
    const ts = targetMap.get(name);
    if (!ts) {
      changes.push({
        id: `schema-rem-${name}`,
        category: 'schema',
        kind: 'removed',
        impact: 'breaking',
        target: `Schema: ${name}`,
        summary: `Removed schema "${name}"`,
        details: [`Had ${bs.properties.length} properties`],
      });
      continue;
    }

    const baseProps = new Map(bs.properties.map((p) => [p.name, p]));
    const targetProps = new Map(ts.properties.map((p) => [p.name, p]));
    const details: string[] = [];
    let impact: OpenApiChangeImpact = 'non-breaking';

    for (const [propName, bp] of baseProps.entries()) {
      const tp = targetProps.get(propName);
      if (!tp) {
        details.push(`- Removed property "${propName}" (${bp.type})`);
        impact = 'breaking';
      } else {
        if (bp.type !== tp.type) {
          details.push(`~ "${propName}" type: ${bp.type} -> ${tp.type}`);
          impact = 'breaking';
        }
        if (!bp.required && tp.required) {
          details.push(`~ "${propName}" became required`);
          impact = 'breaking';
        } else if (bp.required && !tp.required) {
          details.push(`~ "${propName}" became optional`);
        }
      }
    }

    for (const [propName, tp] of targetProps.entries()) {
      if (!baseProps.has(propName)) {
        details.push(`+ Added property "${propName}" (${tp.type}${tp.required ? ', required' : ''})`);
        if (tp.required) impact = 'breaking';
      }
    }

    if (details.length > 0) {
      changes.push({
        id: `schema-mod-${name}`,
        category: 'schema',
        kind: 'modified',
        impact,
        target: `Schema: ${name}`,
        summary: `Modified schema "${name}"`,
        details,
      });
    }
  }

  for (const [name, ts] of targetMap.entries()) {
    if (!baseMap.has(name)) {
      changes.push({
        id: `schema-add-${name}`,
        category: 'schema',
        kind: 'added',
        impact: 'non-breaking',
        target: `Schema: ${name}`,
        summary: `Added schema "${name}"`,
        details: [`${ts.properties.length} properties`],
      });
    }
  }
}

/**
 * Compares two OpenAPI 3.x / Swagger 2.x specifications (JSON or YAML) and detects
 * breaking and non-breaking endpoint, parameter, request/response, and schema changes.
 */
export function diffOpenApiSpecs(baseRaw: string, targetRaw: string): OpenApiDiffResult {
  const base = parseSpecToJsonString(baseRaw);
  const target = parseSpecToJsonString(targetRaw);

  const changes: OpenApiDiffChange[] = [];

  if (base.inspection.version !== target.inspection.version) {
    changes.push({
      id: 'info-version',
      category: 'info',
      kind: 'modified',
      impact: 'info',
      target: 'API Version',
      summary: `Version changed: ${base.inspection.version} -> ${target.inspection.version}`,
      details: [],
    });
  }

  const baseEndpoints = new Map(base.inspection.endpoints.map((ep) => [endpointKey(ep), ep]));
  const targetEndpoints = new Map(target.inspection.endpoints.map((ep) => [endpointKey(ep), ep]));

  for (const [key, baseEp] of baseEndpoints.entries()) {
    const targetEp = targetEndpoints.get(key);
    if (!targetEp) {
      changes.push({
        id: `ep-rem-${key}`,
        category: 'endpoint',
        kind: 'removed',
        impact: 'breaking',
        target: key,
        summary: `Removed endpoint ${key}`,
        details: [baseEp.summary || 'Endpoint deleted'],
      });
    } else {
      compareEndpoints(baseEp, targetEp, changes);
    }
  }

  for (const [key, targetEp] of targetEndpoints.entries()) {
    if (!baseEndpoints.has(key)) {
      changes.push({
        id: `ep-add-${key}`,
        category: 'endpoint',
        kind: 'added',
        impact: 'non-breaking',
        target: key,
        summary: `Added endpoint ${key}`,
        details: [targetEp.summary || 'New endpoint'],
      });
    }
  }

  compareSchemas(base.inspection.schemas, target.inspection.schemas, changes);

  const breakingCount = changes.filter((c) => c.impact === 'breaking').length;
  const nonBreakingCount = changes.filter((c) => c.impact === 'non-breaking').length;
  const infoCount = changes.filter((c) => c.impact === 'info').length;

  return {
    baseTitle: base.inspection.title,
    baseVersion: base.inspection.version,
    targetTitle: target.inspection.title,
    targetVersion: target.inspection.version,
    changes,
    breakingCount,
    nonBreakingCount,
    infoCount,
    normalizedBaseJson: base.normalizedJson,
    normalizedTargetJson: target.normalizedJson,
  };
}

