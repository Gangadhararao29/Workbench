import { sortFreshParsedJsonKeys } from './json-engine';
import {
  inspectOpenApi,
  parseOpenApiDocument,
  resolveEffectiveSchema,
  type OpenApiEndpoint,
  type OpenApiInspection,
  type OpenApiSecurityScheme,
} from './openapi-engine';

export type OpenApiChangeImpact = 'breaking' | 'non-breaking' | 'info';
export type OpenApiChangeKind = 'added' | 'removed' | 'modified';

export interface OpenApiDiffChange {
  id: string;
  category: 'info' | 'endpoint' | 'parameter' | 'requestBody' | 'response' | 'schema' | 'security';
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

interface ParsedSpecBundle {
  doc: Record<string, unknown>;
  normalizedJson: string;
  inspection: OpenApiInspection;
}

interface SchemaFinding {
  message: string;
  impact: OpenApiChangeImpact;
}

function parseSpecToBundle(raw: string): ParsedSpecBundle {
  const parsedObj = parseOpenApiDocument(raw);
  const sortedObj = sortFreshParsedJsonKeys(parsedObj);
  const normalizedJson = JSON.stringify(sortedObj, null, 2);
  const inspection = inspectOpenApi(normalizedJson);
  return {
    doc: sortedObj as Record<string, unknown>,
    normalizedJson,
    inspection,
  };
}

function endpointKey(ep: OpenApiEndpoint): string {
  return `${ep.method.toUpperCase()} ${ep.path}`;
}

function formatValues(vals: unknown[]): string {
  return vals.map((v) => JSON.stringify(v)).join(', ');
}

function normalizeSchemaType(schema: Record<string, unknown>): string {
  const t = schema['type'];
  if (Array.isArray(t)) {
    return t.filter((x) => x !== 'null').join(' | ') || 'null';
  }
  if (typeof t === 'string') return t;
  if (schema['properties']) return 'object';
  if (schema['items']) return 'array';
  if (Array.isArray(schema['oneOf'])) return 'oneOf';
  if (Array.isArray(schema['anyOf'])) return 'anyOf';
  return 'any';
}

function isSchemaNullable(schema: Record<string, unknown>): boolean {
  if (schema['nullable'] === true) return true;
  if (Array.isArray(schema['type']) && schema['type'].includes('null')) return true;
  return false;
}

function diffEnumValues(
  baseEnum: unknown[] | undefined,
  targetEnum: unknown[] | undefined,
  path: string,
  context: 'request' | 'response' | 'schema',
  findings: SchemaFinding[],
): void {
  if (!baseEnum && !targetEnum) return;
  const baseVals = baseEnum ?? [];
  const targetVals = targetEnum ?? [];

  if (!baseEnum && targetEnum) {
    findings.push({
      message: `${path}: added enum constraint [${formatValues(targetVals)}]`,
      impact: context === 'response' ? 'non-breaking' : 'breaking',
    });
    return;
  }
  if (baseEnum && !targetEnum) {
    findings.push({
      message: `${path}: removed enum constraint [${formatValues(baseVals)}]`,
      impact: context === 'response' ? 'breaking' : 'non-breaking',
    });
    return;
  }

  const baseSet = new Set(baseVals.map((v) => JSON.stringify(v)));
  const targetSet = new Set(targetVals.map((v) => JSON.stringify(v)));

  const removed = baseVals.filter((v) => !targetSet.has(JSON.stringify(v)));
  const added = targetVals.filter((v) => !baseSet.has(JSON.stringify(v)));

  if (removed.length > 0) {
    findings.push({
      message: `${path}: removed enum value(s) [${formatValues(removed)}]`,
      impact: context === 'response' ? 'non-breaking' : 'breaking',
    });
  }
  if (added.length > 0) {
    findings.push({
      message: `${path}: added enum value(s) [${formatValues(added)}]`,
      impact: context === 'request' ? 'non-breaking' : 'breaking',
    });
  }
}

function diffNumericConstraint(
  baseVal: unknown,
  targetVal: unknown,
  label: string,
  tighterWhenIncreased: boolean,
  path: string,
  context: 'request' | 'response' | 'schema',
  findings: SchemaFinding[],
): void {
  if (typeof baseVal !== 'number' && typeof targetVal !== 'number') return;
  if (baseVal === targetVal) return;

  let isTighter = false;
  if (typeof baseVal !== 'number' && typeof targetVal === 'number') {
    isTighter = true;
  } else if (typeof baseVal === 'number' && typeof targetVal === 'number') {
    isTighter = tighterWhenIncreased ? targetVal > baseVal : targetVal < baseVal;
  }

  const impact: OpenApiChangeImpact =
    context === 'request'
      ? (isTighter ? 'breaking' : 'non-breaking')
      : context === 'response'
        ? (isTighter ? 'non-breaking' : 'breaking')
        : (isTighter ? 'breaking' : 'non-breaking');

  findings.push({
    message: `${path}: ${label} changed (${baseVal ?? 'none'} -> ${targetVal ?? 'none'})`,
    impact,
  });
}

function diffSchemaNodes(
  rawBase: unknown,
  rawTarget: unknown,
  baseDoc: Record<string, unknown>,
  targetDoc: Record<string, unknown>,
  path: string,
  context: 'request' | 'response' | 'schema',
  visitedPairs: Set<string>,
  findings: SchemaFinding[],
  depth = 0,
): void {
  if (depth > 10 || !rawBase || !rawTarget) return;
  if (typeof rawBase !== 'object' || typeof rawTarget !== 'object') return;

  const baseRec = rawBase as Record<string, unknown>;
  const targetRec = rawTarget as Record<string, unknown>;
  const baseRef = typeof baseRec['$ref'] === 'string' ? (baseRec['$ref'] as string) : '';
  const targetRef = typeof targetRec['$ref'] === 'string' ? (targetRec['$ref'] as string) : '';

  if (baseRef || targetRef) {
    const pairKey = `${baseRef || '@inline'}|${targetRef || '@inline'}`;
    if (visitedPairs.has(pairKey)) return;
    visitedPairs = new Set(visitedPairs);
    visitedPairs.add(pairKey);
  }

  const base = resolveEffectiveSchema(rawBase, baseDoc) as Record<string, unknown>;
  const target = resolveEffectiveSchema(rawTarget, targetDoc) as Record<string, unknown>;

  if (base['$circularRef'] || target['$circularRef']) {
    return;
  }

  const baseType = normalizeSchemaType(base);
  const targetType = normalizeSchemaType(target);
  if (baseType !== targetType) {
    findings.push({
      message: `${path}: type changed (${baseType} -> ${targetType})`,
      impact: 'breaking',
    });
    return;
  }

  const baseFormat = typeof base['format'] === 'string' ? base['format'] : undefined;
  const targetFormat = typeof target['format'] === 'string' ? target['format'] : undefined;
  if ((baseFormat ?? '') !== (targetFormat ?? '')) {
    findings.push({
      message: `${path}: format changed (${baseFormat ?? 'none'} -> ${targetFormat ?? 'none'})`,
      impact: 'breaking',
    });
  }

  const baseNullable = isSchemaNullable(base);
  const targetNullable = isSchemaNullable(target);
  if (baseNullable !== targetNullable) {
    const breaking =
      (context === 'request' && baseNullable && !targetNullable) ||
      ((context === 'response' || context === 'schema') && !baseNullable && targetNullable);
    findings.push({
      message: `${path}: nullable changed (${baseNullable} -> ${targetNullable})`,
      impact: breaking ? 'breaking' : 'non-breaking',
    });
  }

  diffEnumValues(
    Array.isArray(base['enum']) ? (base['enum'] as unknown[]) : undefined,
    Array.isArray(target['enum']) ? (target['enum'] as unknown[]) : undefined,
    path,
    context,
    findings,
  );

  diffNumericConstraint(base['minLength'], target['minLength'], 'minLength', true, path, context, findings);
  diffNumericConstraint(base['maxLength'], target['maxLength'], 'maxLength', false, path, context, findings);
  diffNumericConstraint(base['minimum'], target['minimum'], 'minimum', true, path, context, findings);
  diffNumericConstraint(base['maximum'], target['maximum'], 'maximum', false, path, context, findings);
  diffNumericConstraint(base['minItems'], target['minItems'], 'minItems', true, path, context, findings);
  diffNumericConstraint(base['maxItems'], target['maxItems'], 'maxItems', false, path, context, findings);

  if ((base['pattern'] ?? '') !== (target['pattern'] ?? '')) {
    findings.push({
      message: `${path}: pattern changed (${String(base['pattern'] ?? 'none')} -> ${String(target['pattern'] ?? 'none')})`,
      impact: context === 'response' ? 'non-breaking' : 'breaking',
    });
  }

  // Compare array items
  if (baseType === 'array' || base['items'] || target['items']) {
    if (base['items'] && target['items']) {
      diffSchemaNodes(
        base['items'],
        target['items'],
        baseDoc,
        targetDoc,
        `${path}[]`,
        context,
        visitedPairs,
        findings,
        depth + 1,
      );
    } else if (base['items'] && !target['items']) {
      findings.push({
        message: `${path}[]: array items schema removed`,
        impact: 'breaking',
      });
    } else if (!base['items'] && target['items']) {
      findings.push({
        message: `${path}[]: array items schema added`,
        impact: 'non-breaking',
      });
    }
  }

  // Compare oneOf / anyOf variants
  for (const key of ['oneOf', 'anyOf'] as const) {
    const baseVariants = Array.isArray(base[key]) ? (base[key] as unknown[]) : undefined;
    const targetVariants = Array.isArray(target[key]) ? (target[key] as unknown[]) : undefined;
    if (baseVariants || targetVariants) {
      const bLabels = (baseVariants ?? []).map((v) => normalizeSchemaType(resolveEffectiveSchema(v, baseDoc) as Record<string, unknown>));
      const tLabels = (targetVariants ?? []).map((v) => normalizeSchemaType(resolveEffectiveSchema(v, targetDoc) as Record<string, unknown>));
      if (JSON.stringify(bLabels) !== JSON.stringify(tLabels)) {
        findings.push({
          message: `${path}: ${key} variants changed ([${bLabels.join(', ')}] -> [${tLabels.join(', ')}])`,
          impact: 'breaking',
        });
      }
    }
  }

  // Compare object properties and required list
  const baseProps = (base['properties'] && typeof base['properties'] === 'object' ? base['properties'] : {}) as Record<string, unknown>;
  const targetProps = (target['properties'] && typeof target['properties'] === 'object' ? target['properties'] : {}) as Record<string, unknown>;
  const baseRequired = new Set<string>(Array.isArray(base['required']) ? (base['required'] as string[]) : []);
  const targetRequired = new Set<string>(Array.isArray(target['required']) ? (target['required'] as string[]) : []);

  for (const [propName, baseProp] of Object.entries(baseProps)) {
    const propPath = path ? `${path}.${propName}` : propName;
    const targetProp = targetProps[propName];
    if (!targetProp) {
      findings.push({
        message: `- Removed property "${propPath}"`,
        impact: 'breaking',
      });
      continue;
    }

    const wasReq = baseRequired.has(propName);
    const isReq = targetRequired.has(propName);
    if (!wasReq && isReq) {
      findings.push({
        message: `~ "${propPath}" became required`,
        impact: context === 'response' ? 'non-breaking' : 'breaking',
      });
    } else if (wasReq && !isReq) {
      findings.push({
        message: `~ "${propPath}" became optional`,
        impact: context === 'request' ? 'non-breaking' : 'breaking',
      });
    }

    diffSchemaNodes(
      baseProp,
      targetProp,
      baseDoc,
      targetDoc,
      propPath,
      context,
      visitedPairs,
      findings,
      depth + 1,
    );
  }

  for (const [propName, targetProp] of Object.entries(targetProps)) {
    if (!(propName in baseProps)) {
      const propPath = path ? `${path}.${propName}` : propName;
      const isReq = targetRequired.has(propName);
      const targetPropResolved = resolveEffectiveSchema(targetProp, targetDoc) as Record<string, unknown>;
      const propType = normalizeSchemaType(targetPropResolved);
      const impact: OpenApiChangeImpact =
        context === 'response' ? 'non-breaking' : (isReq ? 'breaking' : 'non-breaking');
      findings.push({
        message: `+ Added property "${propPath}" (${propType}${isReq ? ', required' : ''})`,
        impact,
      });
    }
  }
}

function highestImpact(findings: SchemaFinding[]): OpenApiChangeImpact {
  if (findings.some((f) => f.impact === 'breaking')) return 'breaking';
  if (findings.some((f) => f.impact === 'non-breaking')) return 'non-breaking';
  return 'info';
}

function formatSecurityReqs(reqs: Array<Record<string, string[]>> | undefined): string[] {
  if (!reqs || reqs.length === 0) return [];
  return reqs.map((req) =>
    Object.entries(req)
      .map(([scheme, scopes]) => (scopes?.length ? `${scheme}(${scopes.join(',')})` : scheme))
      .sort()
      .join(' + '),
  );
}

function compareEndpointSecurity(
  baseEp: OpenApiEndpoint,
  targetEp: OpenApiEndpoint,
  targetLabel: string,
  changes: OpenApiDiffChange[],
): void {
  const baseReqs = formatSecurityReqs(baseEp.securityRequirements);
  const targetReqs = formatSecurityReqs(targetEp.securityRequirements);

  if (baseReqs.length === 0 && targetReqs.length > 0) {
    changes.push({
      id: `sec-ep-add-${targetLabel}`,
      category: 'security',
      kind: 'added',
      impact: 'breaking',
      target: targetLabel,
      summary: `Authentication required on ${targetLabel}`,
      details: [`Required security: ${targetReqs.join(' OR ')}`],
    });
    return;
  }

  if (baseReqs.length > 0 && targetReqs.length === 0) {
    changes.push({
      id: `sec-ep-rem-${targetLabel}`,
      category: 'security',
      kind: 'removed',
      impact: 'non-breaking',
      target: targetLabel,
      summary: `Authentication requirement removed from ${targetLabel}`,
      details: [`Previously required: ${baseReqs.join(' OR ')}`],
    });
    return;
  }

  const baseSet = new Set(baseReqs);
  const targetSet = new Set(targetReqs);
  const removedOpts = baseReqs.filter((r) => !targetSet.has(r));
  const addedOpts = targetReqs.filter((r) => !baseSet.has(r));

  if (removedOpts.length > 0 || addedOpts.length > 0) {
    const details: string[] = [];
    if (removedOpts.length > 0) details.push(`Removed option(s): ${removedOpts.join(' OR ')}`);
    if (addedOpts.length > 0) details.push(`Added option(s): ${addedOpts.join(' OR ')}`);
    changes.push({
      id: `sec-ep-mod-${targetLabel}`,
      category: 'security',
      kind: 'modified',
      impact: removedOpts.length > 0 ? 'breaking' : 'non-breaking',
      target: targetLabel,
      summary: `Updated security requirements on ${targetLabel}`,
      details,
    });
  }
}

function compareSecuritySchemes(
  baseSchemes: OpenApiSecurityScheme[],
  targetSchemes: OpenApiSecurityScheme[],
  changes: OpenApiDiffChange[],
): void {
  const baseMap = new Map(baseSchemes.map((s) => [s.name, s]));
  const targetMap = new Map(targetSchemes.map((s) => [s.name, s]));

  for (const [name, bs] of baseMap.entries()) {
    const ts = targetMap.get(name);
    if (!ts) {
      changes.push({
        id: `sec-scheme-rem-${name}`,
        category: 'security',
        kind: 'removed',
        impact: 'breaking',
        target: `Security Scheme: ${name}`,
        summary: `Removed security scheme "${name}"`,
        details: [`Type: ${bs.type}`],
      });
    } else {
      const diffs: string[] = [];
      if (bs.type !== ts.type) diffs.push(`type: ${bs.type} -> ${ts.type}`);
      if ((bs.in ?? '') !== (ts.in ?? '')) diffs.push(`in: ${bs.in ?? 'none'} -> ${ts.in ?? 'none'}`);
      if ((bs.scheme ?? '') !== (ts.scheme ?? '')) diffs.push(`scheme: ${bs.scheme ?? 'none'} -> ${ts.scheme ?? 'none'}`);
      if ((bs.bearerFormat ?? '') !== (ts.bearerFormat ?? '')) diffs.push(`bearerFormat: ${bs.bearerFormat ?? 'none'} -> ${ts.bearerFormat ?? 'none'}`);
      if ((bs.paramName ?? '') !== (ts.paramName ?? '')) diffs.push(`name: ${bs.paramName ?? 'none'} -> ${ts.paramName ?? 'none'}`);
      if (diffs.length > 0) {
        changes.push({
          id: `sec-scheme-mod-${name}`,
          category: 'security',
          kind: 'modified',
          impact: 'breaking',
          target: `Security Scheme: ${name}`,
          summary: `Modified security scheme "${name}"`,
          details: diffs,
        });
      }
    }
  }

  for (const [name, ts] of targetMap.entries()) {
    if (!baseMap.has(name)) {
      changes.push({
        id: `sec-scheme-add-${name}`,
        category: 'security',
        kind: 'added',
        impact: 'non-breaking',
        target: `Security Scheme: ${name}`,
        summary: `Added security scheme "${name}"`,
        details: [`Type: ${ts.type}${ts.scheme ? ` (${ts.scheme})` : ''}`],
      });
    }
  }
}

function compareEndpoints(
  baseEp: OpenApiEndpoint,
  targetEp: OpenApiEndpoint,
  baseDoc: Record<string, unknown>,
  targetDoc: Record<string, unknown>,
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

  compareEndpointSecurity(baseEp, targetEp, targetLabel, changes);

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
      if ((bp.format ?? '') !== (tp.format ?? '')) {
        details.push(`format: ${bp.format ?? 'none'} -> ${tp.format ?? 'none'}`);
        impact = 'breaking';
      }
      const enumFindings: SchemaFinding[] = [];
      diffEnumValues(bp.enum, tp.enum, `param "${bp.name}"`, 'request', enumFindings);
      for (const f of enumFindings) {
        details.push(f.message);
        if (f.impact === 'breaking') impact = 'breaking';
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
    const findings: SchemaFinding[] = [];
    if (!baseEp.requestBody.required && targetEp.requestBody.required) {
      findings.push({ message: 'required: false -> true', impact: 'breaking' });
    } else if (baseEp.requestBody.required && !targetEp.requestBody.required) {
      findings.push({ message: 'required: true -> false', impact: 'non-breaking' });
    }
    const baseTypes = new Set(baseEp.requestBody.contentTypes);
    const targetTypes = new Set(targetEp.requestBody.contentTypes);
    for (const ct of baseTypes) {
      if (!targetTypes.has(ct)) {
        findings.push({ message: `Removed content-type: ${ct}`, impact: 'breaking' });
      }
    }
    for (const ct of targetTypes) {
      if (!baseTypes.has(ct)) {
        findings.push({ message: `Added content-type: ${ct}`, impact: 'non-breaking' });
      }
    }
    // Deep compare shared content-type schemas
    for (const ct of baseTypes) {
      if (!targetTypes.has(ct)) continue;
      const bs = baseEp.requestBody.contentSchemas?.[ct];
      const ts = targetEp.requestBody.contentSchemas?.[ct];
      if (bs && ts) {
        diffSchemaNodes(bs, ts, baseDoc, targetDoc, `body (${ct})`, 'request', new Set(), findings);
      }
    }
    if (findings.length > 0) {
      changes.push({
        id: `req-mod-${targetLabel}`,
        category: 'requestBody',
        kind: 'modified',
        impact: highestImpact(findings),
        target: targetLabel,
        summary: 'Modified request body',
        details: findings.map((f) => f.message),
      });
    }
  }

  // Responses comparison
  const baseResps = new Map(baseEp.responses.map((r) => [r.statusCode, r]));
  const targetResps = new Map(targetEp.responses.map((r) => [r.statusCode, r]));
  for (const [code, br] of baseResps.entries()) {
    const tr = targetResps.get(code);
    if (!tr) {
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
    } else {
      const findings: SchemaFinding[] = [];
      const baseCts = new Set(br.contentTypes);
      const targetCts = new Set(tr.contentTypes);
      for (const ct of baseCts) {
        if (!targetCts.has(ct)) {
          findings.push({ message: `Removed response content-type: ${ct}`, impact: 'breaking' });
        }
      }
      for (const ct of targetCts) {
        if (!baseCts.has(ct)) {
          findings.push({ message: `Added response content-type: ${ct}`, impact: 'non-breaking' });
        }
      }
      if (br.schema && tr.schema) {
        diffSchemaNodes(br.schema, tr.schema, baseDoc, targetDoc, `response ${code}`, 'response', new Set(), findings);
      }
      if (findings.length > 0) {
        changes.push({
          id: `resp-mod-${targetLabel}-${code}`,
          category: 'response',
          kind: 'modified',
          impact: highestImpact(findings),
          target: `${targetLabel} (${code})`,
          summary: `Modified ${code} response schema`,
          details: findings.map((f) => f.message),
        });
      }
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

function getRawSchemasMap(doc: Record<string, unknown>): Record<string, unknown> {
  const components = doc['components'] as Record<string, unknown> | undefined;
  return (
    (components?.['schemas'] as Record<string, unknown> | undefined) ??
    (doc['definitions'] as Record<string, unknown> | undefined) ??
    {}
  );
}

function compareSchemas(
  baseDoc: Record<string, unknown>,
  targetDoc: Record<string, unknown>,
  changes: OpenApiDiffChange[],
): void {
  const baseMap = getRawSchemasMap(baseDoc);
  const targetMap = getRawSchemasMap(targetDoc);

  for (const [name, bs] of Object.entries(baseMap)) {
    const ts = targetMap[name];
    if (!ts) {
      const resolved = resolveEffectiveSchema(bs, baseDoc);
      const propCount = Object.keys(resolved.properties ?? {}).length;
      changes.push({
        id: `schema-rem-${name}`,
        category: 'schema',
        kind: 'removed',
        impact: 'breaking',
        target: `Schema: ${name}`,
        summary: `Removed schema "${name}"`,
        details: [`Had ${propCount} properties`],
      });
      continue;
    }

    const findings: SchemaFinding[] = [];
    const schemaRef = `#/components/schemas/${name}`;
    diffSchemaNodes(
      bs,
      ts,
      baseDoc,
      targetDoc,
      name,
      'schema',
      new Set([`${schemaRef}|${schemaRef}`]),
      findings,
    );

    if (findings.length > 0) {
      changes.push({
        id: `schema-mod-${name}`,
        category: 'schema',
        kind: 'modified',
        impact: highestImpact(findings),
        target: `Schema: ${name}`,
        summary: `Modified schema "${name}"`,
        details: findings.map((f) => f.message),
      });
    }
  }

  for (const [name, ts] of Object.entries(targetMap)) {
    if (!(name in baseMap)) {
      const resolved = resolveEffectiveSchema(ts, targetDoc);
      const propCount = Object.keys(resolved.properties ?? {}).length;
      changes.push({
        id: `schema-add-${name}`,
        category: 'schema',
        kind: 'added',
        impact: 'non-breaking',
        target: `Schema: ${name}`,
        summary: `Added schema "${name}"`,
        details: [`${propCount} properties`],
      });
    }
  }
}

/**
 * Compares two OpenAPI 3.x / Swagger 2.x specifications (JSON or YAML) and detects
 * breaking and non-breaking endpoint, parameter, request/response, schema, and security changes.
 */
export function diffOpenApiSpecs(baseRaw: string, targetRaw: string): OpenApiDiffResult {
  const base = parseSpecToBundle(baseRaw);
  const target = parseSpecToBundle(targetRaw);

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

  compareSecuritySchemes(
    base.inspection.securitySchemes,
    target.inspection.securitySchemes,
    changes,
  );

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
      compareEndpoints(baseEp, targetEp, base.doc, target.doc, changes);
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

  compareSchemas(base.doc, target.doc, changes);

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
