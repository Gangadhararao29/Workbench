import { load as loadYaml } from 'js-yaml';
import type { OpenAPIObject, OperationObject, ParameterObject, RequestBodyObject, ResponseObject, SchemaObject, ServerObject, TagObject } from 'openapi3-ts/oas30';

export interface OpenApiParameter {
  name: string;
  in: 'path' | 'query' | 'header' | 'cookie';
  required: boolean;
  description?: string;
  type?: string;
  format?: string;
  defaultValue?: unknown;
  example?: unknown;
  enum?: unknown[];
  schema?: unknown;
}

export interface OpenApiRequestBody {
  description?: string;
  required: boolean;
  contentTypes: string[];
  schema?: unknown;
  contentSchemas?: Record<string, unknown>;
  example?: unknown;
  sampleJson?: string;
}

export interface OpenApiResponse {
  statusCode: string;
  description: string;
  contentTypes: string[];
  schema?: unknown;
  contentSchemas?: Record<string, unknown>;
}

export interface OpenApiServer {
  url: string;
  description?: string;
}

export interface OpenApiTag {
  name: string;
  description?: string;
}

export interface OpenApiSecurityScheme {
  name: string;
  type: string;
  description?: string;
  in?: string;
  scheme?: string;
  bearerFormat?: string;
  paramName?: string;
}

export interface OpenApiSchemaProperty {
  name: string;
  type: string;
  format?: string;
  description?: string;
  required: boolean;
  nullable?: boolean;
  enum?: unknown[];
  example?: unknown;
  circularRef?: string;
  children?: OpenApiSchemaProperty[];
}

export interface OpenApiSchemaDetail {
  name: string;
  type: string;
  description?: string;
  required: string[];
  enum?: unknown[];
  nullable?: boolean;
  hasCircularRef?: boolean;
  properties: OpenApiSchemaProperty[];
  sampleJson: string;
}

export interface OpenApiEndpoint {
  id: string;
  method: string;
  path: string;
  summary: string;
  description?: string;
  operationId?: string;
  tags: string[];
  deprecated: boolean;
  parameters: OpenApiParameter[];
  requestBody?: OpenApiRequestBody;
  responses: OpenApiResponse[];
  security: string[];
  securityRequirements?: Array<Record<string, string[]>>;
  curl: string;
}

export interface OpenApiInspection {
  title: string;
  version: string;
  specVersion: string;
  description?: string;
  servers: OpenApiServer[];
  tags: OpenApiTag[];
  securitySchemes: OpenApiSecurityScheme[];
  globalSecurity: Array<Record<string, string[]>>;
  endpoints: OpenApiEndpoint[];
  schemas: OpenApiSchemaDetail[];
  warnings: string[];
}

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'] as const;

/**
 * Parses and validates an OpenAPI 3.x or Swagger 2.0 JSON/YAML string.
 */
export function parseOpenApiDocument(source: string): OpenAPIObject {
  const trimmed = source.trim();
  if (!trimmed) {
    throw new Error('OpenAPI document is empty.');
  }

  let parsed: unknown;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      throw new Error(`Invalid JSON syntax: ${(err as Error).message}`);
    }
  } else {
    try {
      parsed = loadYaml(trimmed);
    } catch (err) {
      throw new Error(`Invalid YAML syntax: ${(err as Error).message}`);
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('OpenAPI specification must be a JSON or YAML object.');
  }

  const record = parsed as Record<string, unknown>;
  const openapiVer = typeof record['openapi'] === 'string' ? record['openapi'].trim() : '';
  const swaggerVer = typeof record['swagger'] === 'string' ? record['swagger'].trim() : '';

  if (!openapiVer && !swaggerVer) {
    throw new Error(
      'Missing "openapi" (3.x) or "swagger" (2.0) version field. Provide a valid OpenAPI or Swagger document.',
    );
  }

  if (openapiVer && !/^3\.\d+/.test(openapiVer)) {
    throw new Error(`Unsupported OpenAPI version "${openapiVer}". Expected 3.x.`);
  }

  if (swaggerVer && !/^2\.0/.test(swaggerVer)) {
    throw new Error(`Unsupported Swagger version "${swaggerVer}". Expected 2.0.`);
  }

  if (record['paths'] !== undefined && (typeof record['paths'] !== 'object' || record['paths'] === null || Array.isArray(record['paths']))) {
    throw new Error('Invalid "paths" field: expected an object mapping path strings to path items.');
  }

  return parsed as OpenAPIObject;
}

/**
 * Parse and inspect an OpenAPI 3.x / Swagger 2.x JSON or YAML document.
 * Resolves local #/... $refs on demand without stack overflows on circular references.
 */
export function inspectOpenApi(source: string, defaultServerUrl?: string): OpenApiInspection {
  const document = parseOpenApiDocument(source);
  const warnings: string[] = [];
  const warningSet = new Set<string>();
  const addWarning = (msg: string) => {
    if (!warningSet.has(msg)) {
      warningSet.add(msg);
      warnings.push(msg);
    }
  };

  const docRecord = document as unknown as Record<string, unknown>;
  const specVersion =
    typeof docRecord['openapi'] === 'string'
      ? `OpenAPI ${docRecord['openapi']}`
      : `Swagger ${String(docRecord['swagger'] ?? '2.0')}`;

  const rawInfo = docRecord['info'];
  if (!rawInfo || typeof rawInfo !== 'object' || Array.isArray(rawInfo)) {
    addWarning('Missing "info" metadata object.');
  }
  const info = (rawInfo && typeof rawInfo === 'object' ? rawInfo : {}) as Record<string, unknown>;
  const title = typeof info['title'] === 'string' && info['title'].trim() ? info['title'] : 'OpenAPI Specification';
  const version = typeof info['version'] === 'string' && info['version'].trim() ? info['version'] : '1.0.0';
  const description = typeof info['description'] === 'string' ? info['description'] : '';

  // Extract servers
  let servers: OpenApiServer[] = [];
  if (Array.isArray(document.servers) && document.servers.length > 0) {
    servers = document.servers.map((s: ServerObject) => ({
      url: s?.url || '/',
      description: s?.description,
    }));
  } else if (docRecord['host']) {
    const host = String(docRecord['host']);
    const basePath = typeof docRecord['basePath'] === 'string' ? docRecord['basePath'] : '';
    const schemes = Array.isArray(docRecord['schemes']) && docRecord['schemes'].length > 0
      ? (docRecord['schemes'] as string[])
      : ['https'];
    servers = [{ url: `${schemes[0]}://${host}${basePath}`, description: 'Swagger 2.0 Host' }];
  } else {
    servers = [{ url: 'https://api.example.com/v1', description: 'Default Server' }];
  }

  const activeServerUrl = defaultServerUrl || servers[0]?.url || 'https://api.example.com';

  // Extract tags
  const definedTags: OpenApiTag[] = Array.isArray(document.tags)
    ? document.tags
        .filter((t): t is TagObject => Boolean(t && typeof t.name === 'string'))
        .map((t) => ({ name: t.name, description: t.description }))
    : [];

  // Extract security schemes (OAS 3.x components.securitySchemes or Swagger 2.0 securityDefinitions)
  const components = (docRecord['components'] as Record<string, unknown> | undefined) ?? {};
  const rawSecSchemes =
    (components['securitySchemes'] as Record<string, unknown> | undefined) ??
    (docRecord['securityDefinitions'] as Record<string, unknown> | undefined) ??
    {};

  const securitySchemes: OpenApiSecurityScheme[] = Object.entries(rawSecSchemes).map(([name, raw]) => {
    const resolved = resolveRefShallow(raw, document, new Set(), addWarning) as Record<string, unknown>;
    return {
      name,
      type: String(resolved['type'] ?? 'unknown'),
      description: typeof resolved['description'] === 'string' ? resolved['description'] : undefined,
      in: typeof resolved['in'] === 'string' ? resolved['in'] : undefined,
      scheme: typeof resolved['scheme'] === 'string' ? resolved['scheme'] : undefined,
      bearerFormat: typeof resolved['bearerFormat'] === 'string' ? resolved['bearerFormat'] : undefined,
      paramName: typeof resolved['name'] === 'string' ? resolved['name'] : undefined,
    };
  });

  const globalSecurity: Array<Record<string, string[]>> = Array.isArray(document.security)
    ? (document.security as Array<Record<string, string[]>>)
    : [];

  // Extract schemas
  const schemasObj =
    (components['schemas'] as Record<string, unknown> | undefined) ??
    (docRecord['definitions'] as Record<string, unknown> | undefined) ??
    {};

  const schemas: OpenApiSchemaDetail[] = Object.entries(schemasObj).map(([name, rawSchema]) => {
    const schemaRef = `#/components/schemas/${name}`;
    const resolved = resolveEffectiveSchema(rawSchema, document, new Set([schemaRef]), addWarning);
    const requiredList = Array.isArray(resolved.required) ? resolved.required : [];
    const circularTracker = { detected: Boolean(resolved.$circularRef) };
    const props = extractSchemaProperties(resolved, document, new Set([schemaRef]), addWarning, circularTracker, 0);
    if (circularTracker.detected) {
      addWarning(`Circular schema reference detected in "${name}".`);
    }

    return {
      name,
      type: formatSchemaTypeLabel(rawSchema, document, new Set([schemaRef])),
      description: resolved.description,
      required: requiredList,
      enum: resolved.enum,
      nullable: Boolean((resolved as unknown as Record<string, unknown>)['nullable']),
      hasCircularRef: circularTracker.detected,
      properties: props,
      sampleJson: JSON.stringify(
        generateSampleFromSchema(rawSchema as SchemaObject, 0, new Set([schemaRef]), document),
        null,
        2,
      ),
    };
  });

  // Extract endpoints
  const endpoints: OpenApiEndpoint[] = Object.entries(document.paths ?? {}).flatMap(([path, rawPathItem]) => {
    if (!rawPathItem || typeof rawPathItem !== 'object') return [];
    const item = resolveRefShallow(rawPathItem, document, new Set(), addWarning) as Record<string, unknown>;
    const commonParameters = Array.isArray(item['parameters']) ? (item['parameters'] as unknown[]) : [];

    return HTTP_METHODS.filter((method) => method in item && item[method] && typeof item[method] === 'object').map((method) => {
      const operation = resolveRefShallow<OperationObject>(item[method], document, new Set(), addWarning);
      const methodUpper = method.toUpperCase();
      const operationParameters = Array.isArray(operation.parameters) ? (operation.parameters as unknown[]) : [];

      const allParamsMap = new Map<string, ParameterObject>();
      for (const rawP of [...commonParameters, ...operationParameters]) {
        const p = resolveRefShallow<ParameterObject>(rawP, document, new Set(), addWarning);
        if (p && p.name && p.in) {
          allParamsMap.set(`${p.in}:${p.name}`, p);
        }
      }

      const parameters: OpenApiParameter[] = Array.from(allParamsMap.values()).map((p) => {
        const pRecord = p as unknown as Record<string, unknown>;
        const resolvedSchema = p.schema
          ? resolveEffectiveSchema(p.schema, document, new Set(), addWarning)
          : undefined;
        const pType = resolvedSchema
          ? formatSchemaTypeLabel(p.schema, document, new Set())
          : pRecord['type']
            ? String(pRecord['type'])
            : undefined;

        return {
          name: p.name,
          in: p.in as 'path' | 'query' | 'header' | 'cookie',
          required: Boolean(p.required || p.in === 'path'),
          description: p.description,
          type: pType,
          format: resolvedSchema?.format,
          defaultValue: pRecord['default'] ?? resolvedSchema?.default,
          example: p.example ?? resolvedSchema?.example,
          enum: resolvedSchema?.enum,
          schema: resolvedSchema,
        };
      });

      // Request Body (OAS 3.x requestBody or Swagger 2.0 body/formData parameters)
      let requestBody: OpenApiRequestBody | undefined;
      if (operation.requestBody) {
        const rawBody = resolveRefShallow<RequestBodyObject>(operation.requestBody, document, new Set(), addWarning);
        const content = rawBody.content || {};
        const contentTypes = Object.keys(content);
        const contentSchemas: Record<string, unknown> = {};
        for (const ct of contentTypes) {
          if (content[ct]?.schema) {
            contentSchemas[ct] = resolveSchemaTreeSafe(content[ct].schema, document, new Set(), addWarning, 0);
          }
        }
        const preferredCt = content['application/json'] ? 'application/json' : contentTypes[0];
        const mediaObj = preferredCt ? content[preferredCt] : undefined;
        const bodySchema = mediaObj?.schema as SchemaObject | undefined;
        const sample =
          mediaObj?.example ??
          (bodySchema ? generateSampleFromSchema(bodySchema, 0, new Set(), document) : undefined);

        requestBody = {
          description: rawBody.description,
          required: Boolean(rawBody.required),
          contentTypes,
          schema: bodySchema ? contentSchemas[preferredCt!] : undefined,
          contentSchemas,
          example: sample,
          sampleJson: sample !== undefined ? JSON.stringify(sample, null, 2) : undefined,
        };
      }

      // Responses
      const responses: OpenApiResponse[] = Object.entries(operation.responses ?? {}).map(([statusCode, rawResp]) => {
        const resObj = resolveRefShallow<ResponseObject>(rawResp, document, new Set(), addWarning);
        const content = resObj?.content || {};
        const contentTypes = Object.keys(content);
        const contentSchemas: Record<string, unknown> = {};
        for (const ct of contentTypes) {
          if (content[ct]?.schema) {
            contentSchemas[ct] = resolveSchemaTreeSafe(content[ct].schema, document, new Set(), addWarning, 0);
          }
        }
        const rawSwgSchema = (resObj as unknown as Record<string, unknown>)?.['schema'];
        const primarySchema =
          contentSchemas['application/json'] ??
          (contentTypes[0] ? contentSchemas[contentTypes[0]] : undefined) ??
          (rawSwgSchema ? resolveSchemaTreeSafe(rawSwgSchema, document, new Set(), addWarning, 0) : undefined);

        return {
          statusCode,
          description: resObj?.description ?? '',
          contentTypes,
          schema: primarySchema,
          contentSchemas,
        };
      });

      // Security
      const effectiveSecurity = Array.isArray(operation.security)
        ? (operation.security as Array<Record<string, string[]>>)
        : globalSecurity;
      const securityList = Array.from(
        new Set(effectiveSecurity.flatMap((sec) => Object.keys(sec ?? {}))),
      );

      const tags = Array.isArray(operation.tags) && operation.tags.length > 0 ? operation.tags : ['General'];

      const endpointObj: OpenApiEndpoint = {
        id: `${methodUpper}-${path}`,
        method: methodUpper,
        path,
        summary: operation.summary ?? operation.description ?? '',
        description: operation.description,
        operationId: operation.operationId,
        tags,
        deprecated: Boolean(operation.deprecated),
        parameters,
        requestBody,
        responses,
        security: securityList,
        securityRequirements: effectiveSecurity,
        curl: '',
      };

      endpointObj.curl = generateCurlCommand(endpointObj, activeServerUrl, { multiline: true });
      return endpointObj;
    });
  });

  return {
    title,
    version,
    specVersion,
    description,
    servers,
    tags: definedTags,
    securitySchemes,
    globalSecurity,
    endpoints,
    schemas,
    warnings,
  };
}

/**
 * Generate a ready-to-use cURL command for an endpoint.
 */
export function generateCurlCommand(
  endpoint: OpenApiEndpoint,
  serverUrl: string = 'https://api.example.com',
  options: { multiline?: boolean; token?: string } = { multiline: true }
): string {
  const multiline = options.multiline ?? true;
  const sep = multiline ? ' \\\n  ' : ' ';

  // Sanitize server URL (remove trailing slash)
  const cleanServerUrl = serverUrl.replace(/\/+$/, '');

  // Replace path parameters: e.g. /users/{id} -> /users/1
  let resolvedPath = endpoint.path;
  const pathParams = endpoint.parameters.filter(p => p.in === 'path');
  for (const p of pathParams) {
    const val = p.example ?? p.defaultValue ?? (p.type === 'integer' || p.type === 'number' ? '1' : 'sample_id');
    resolvedPath = resolvedPath.replace(`{${p.name}}`, encodeURIComponent(String(val)));
  }

  // Handle Query Parameters
  const queryParams = endpoint.parameters.filter(p => p.in === 'query');
  const queryParts: string[] = [];
  for (const q of queryParams) {
    const val = q.example ?? q.defaultValue ?? (q.type === 'integer' ? '1' : q.type === 'boolean' ? 'true' : 'value');
    queryParts.push(`${encodeURIComponent(q.name)}=${encodeURIComponent(String(val))}`);
  }

  const fullUrl = queryParts.length > 0
    ? `${cleanServerUrl}${resolvedPath}?${queryParts.join('&')}`
    : `${cleanServerUrl}${resolvedPath}`;

  const parts: string[] = [`curl -X ${endpoint.method} "${fullUrl}"`];

  // Headers
  if (endpoint.requestBody && (!endpoint.requestBody.contentTypes.length || endpoint.requestBody.contentTypes.includes('application/json'))) {
    parts.push(`-H "Content-Type: application/json"`);
  } else if (endpoint.requestBody?.contentTypes[0]) {
    parts.push(`-H "Content-Type: ${endpoint.requestBody.contentTypes[0]}"`);
  }

  // Header parameters
  const headerParams = endpoint.parameters.filter(p => p.in === 'header');
  for (const h of headerParams) {
    const val = h.example ?? h.defaultValue ?? 'example-header-value';
    parts.push(`-H "${h.name}: ${val}"`);
  }

  // Security Headers
  if (endpoint.security.length > 0) {
    const hasBearer = endpoint.security.some(s => s.toLowerCase().includes('bearer') || s.toLowerCase().includes('jwt') || s.toLowerCase().includes('token'));
    const hasApiKey = endpoint.security.some(s => s.toLowerCase().includes('api') || s.toLowerCase().includes('key'));

    if (hasBearer) {
      parts.push(`-H "Authorization: Bearer ${options.token || 'YOUR_ACCESS_TOKEN'}"`);
    } else if (hasApiKey) {
      parts.push(`-H "X-API-KEY: YOUR_API_KEY"`);
    } else {
      parts.push(`-H "Authorization: Bearer ${options.token || 'YOUR_ACCESS_TOKEN'}"`);
    }
  }

  // Request Body
  if (['POST', 'PUT', 'PATCH'].includes(endpoint.method) && endpoint.requestBody?.sampleJson) {
    const jsonStr = endpoint.requestBody.sampleJson.replace(/\r?\n\s*/g, ' ');
    parts.push(`-d '${jsonStr}'`);
  }

  return parts.join(sep);
}

/**
 * Generate a realistic sample JavaScript value from a SchemaObject,
 * safely handling $ref, allOf/oneOf/anyOf, and circular references.
 */
export function generateSampleFromSchema(
  schema: SchemaObject,
  depth = 0,
  seenRefs: Set<string> = new Set(),
  rootDoc?: unknown,
): unknown {
  if (depth > 5 || !schema || typeof schema !== 'object') return {};

  const rec = schema as unknown as Record<string, unknown>;
  if (typeof rec['$ref'] === 'string') {
    const ref = rec['$ref'] as string;
    if (seenRefs.has(ref)) return {};
    if (ref.startsWith('#/') && rootDoc) {
      const target = resolvePointer(rootDoc, ref.slice(2));
      if (target && typeof target === 'object') {
        const nextSeen = new Set(seenRefs);
        nextSeen.add(ref);
        return generateSampleFromSchema(target as SchemaObject, depth, nextSeen, rootDoc);
      }
    }
    return {};
  }

  if (schema.example !== undefined) return schema.example;
  if (schema.default !== undefined) return schema.default;

  if (schema.enum && schema.enum.length > 0) {
    return schema.enum[0];
  }

  if (Array.isArray(schema.allOf) && schema.allOf.length > 0) {
    const merged: Record<string, unknown> = Object.create(null);
    for (const part of schema.allOf) {
      const val = generateSampleFromSchema(part as SchemaObject, depth + 1, seenRefs, rootDoc);
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        Object.assign(merged, val);
      }
    }
    return merged;
  }

  const variants = schema.oneOf ?? schema.anyOf;
  if (Array.isArray(variants) && variants.length > 0) {
    return generateSampleFromSchema(variants[0] as SchemaObject, depth, seenRefs, rootDoc);
  }

  const rawType = schema.type || (schema.properties ? 'object' : schema.items ? 'array' : 'string');
  const type = String(Array.isArray(rawType) ? rawType[0] : rawType);

  switch (type) {
    case 'string':
      if (schema.format === 'date-time') return new Date().toISOString();
      if (schema.format === 'date') return new Date().toISOString().split('T')[0];
      if (schema.format === 'email') return 'user@example.com';
      if (schema.format === 'uuid') return 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d';
      if (schema.format === 'uri' || schema.format === 'url') return 'https://example.com';
      return 'string_value';

    case 'number':
    case 'float':
    case 'double':
      return 19.99;

    case 'integer':
    case 'int32':
    case 'int64':
      return 1;

    case 'boolean':
      return true;

    case 'array':
      if (schema.items) {
        return [generateSampleFromSchema(schema.items as SchemaObject, depth + 1, seenRefs, rootDoc)];
      }
      return [];

    case 'object': {
      const obj: Record<string, unknown> = Object.create(null);
      if (schema.properties) {
        for (const [key, propSchema] of Object.entries(schema.properties)) {
          obj[key] = generateSampleFromSchema(propSchema as SchemaObject, depth + 1, seenRefs, rootDoc);
        }
      }
      return obj;
    }

    default:
      return {};
  }
}

// ---------------------------------------------------------------------------
// Cycle-safe local #/... $ref helpers (no global cloning, no infinite recursion)
// External http:// or file:// $refs are left unresolved by design.
// ---------------------------------------------------------------------------

export type ResolvedSchemaObject = SchemaObject & {
  $circularRef?: string;
  $unresolvedRef?: string;
};

export function resolvePointer(root: unknown, pointer: string): unknown {
  if (!pointer) return root;
  return pointer.split('/').reduce((node: unknown, segment) => {
    if (node === null || typeof node !== 'object') return undefined;
    const key = decodeURIComponent(segment.replace(/~1/g, '/').replace(/~0/g, '~'));
    if (!Object.prototype.hasOwnProperty.call(node, key)) return undefined;
    return (node as Record<string, unknown>)[key];
  }, root);
}

function refLabel(ref: string): string {
  const parts = ref.split('/');
  return parts[parts.length - 1] || ref;
}

function resolveRefShallow<T = Record<string, unknown>>(
  node: unknown,
  rootDoc: unknown,
  seenRefs: Set<string>,
  addWarning?: (msg: string) => void,
): T {
  if (!node || typeof node !== 'object') return {} as T;
  const obj = node as Record<string, unknown>;
  if (typeof obj['$ref'] !== 'string') return obj as T;

  const ref = obj['$ref'] as string;
  if (!ref.startsWith('#/')) {
    addWarning?.(`External $ref "${ref}" was not fetched (local resolution only).`);
    return obj as T;
  }
  if (seenRefs.has(ref)) {
    return { ...obj, $circularRef: ref } as T;
  }

  const target = resolvePointer(rootDoc, ref.slice(2));
  if (!target || typeof target !== 'object') {
    addWarning?.(`Unresolved $ref "${ref}".`);
    return { ...obj, $unresolvedRef: ref } as T;
  }

  const nextSeen = new Set(seenRefs);
  nextSeen.add(ref);
  const resolvedTarget = resolveRefShallow<Record<string, unknown>>(target, rootDoc, nextSeen, addWarning);

  // Merge sibling properties (OpenAPI 3.1 / JSON Schema 2020-12) without mutating rootDoc
  const siblings: Record<string, unknown> = Object.create(null);
  for (const [k, v] of Object.entries(obj)) {
    if (k !== '$ref') siblings[k] = v;
  }
  return { ...resolvedTarget, ...siblings } as T;
}

export function resolveEffectiveSchema(
  rawSchema: unknown,
  rootDoc: unknown,
  seenRefs: Set<string> = new Set(),
  addWarning?: (msg: string) => void,
): ResolvedSchemaObject {
  if (!rawSchema || typeof rawSchema !== 'object') return {};
  const obj = rawSchema as Record<string, unknown>;

  let current = obj;
  const localSeen = new Set(seenRefs);

  if (typeof current['$ref'] === 'string') {
    const ref = current['$ref'] as string;
    if (!ref.startsWith('#/')) {
      addWarning?.(`External $ref "${ref}" was not fetched (local resolution only).`);
      return current as ResolvedSchemaObject;
    }
    if (localSeen.has(ref)) {
      return {
        type: 'object',
        description: `Circular reference to ${refLabel(ref)} (${ref})`,
        $circularRef: ref,
      } as ResolvedSchemaObject;
    }
    const target = resolvePointer(rootDoc, ref.slice(2));
    if (!target || typeof target !== 'object') {
      addWarning?.(`Unresolved $ref "${ref}".`);
      return {
        ...current,
        $unresolvedRef: ref,
      } as ResolvedSchemaObject;
    }
    localSeen.add(ref);
    const resolvedTarget = resolveEffectiveSchema(target, rootDoc, localSeen, addWarning);
    const siblings: Record<string, unknown> = Object.create(null);
    for (const [k, v] of Object.entries(current)) {
      if (k !== '$ref') siblings[k] = v;
    }
    current = { ...resolvedTarget, ...siblings };
  }

  // Merge allOf into a unified properties + required view
  if (Array.isArray(current['allOf']) && current['allOf'].length > 0) {
    const mergedProps: Record<string, unknown> = Object.assign(Object.create(null), {
      ...((current['properties'] as Record<string, unknown>) ?? {}),
    });
    const mergedRequired = new Set<string>(
      Array.isArray(current['required']) ? (current['required'] as string[]) : [],
    );
    let mergedType = current['type'];
    for (const part of current['allOf']) {
      const resolvedPart = resolveEffectiveSchema(part, rootDoc, localSeen, addWarning);
      if (resolvedPart.properties) {
        Object.assign(mergedProps, resolvedPart.properties);
      }
      if (Array.isArray(resolvedPart.required)) {
        for (const req of resolvedPart.required) mergedRequired.add(req);
      }
      if (!mergedType && resolvedPart.type) {
        mergedType = resolvedPart.type;
      }
    }
    return {
      ...(current as SchemaObject),
      type: (mergedType as SchemaObject['type']) ?? (Object.keys(mergedProps).length > 0 ? 'object' : undefined),
      properties: Object.keys(mergedProps).length > 0 ? (mergedProps as SchemaObject['properties']) : (current['properties'] as SchemaObject['properties']),
      required: mergedRequired.size > 0 ? Array.from(mergedRequired) : (current['required'] as string[] | undefined),
    };
  }

  return current as ResolvedSchemaObject;
}

function resolveSchemaTreeSafe(
  rawSchema: unknown,
  rootDoc: unknown,
  seenRefs: Set<string>,
  addWarning: (msg: string) => void,
  depth: number,
): unknown {
  if (depth > 8 || !rawSchema || typeof rawSchema !== 'object') return rawSchema;
  if (Array.isArray(rawSchema)) {
    return rawSchema.map((item) => resolveSchemaTreeSafe(item, rootDoc, seenRefs, addWarning, depth + 1));
  }
  const obj = rawSchema as Record<string, unknown>;
  if (typeof obj['$ref'] === 'string') {
    const ref = obj['$ref'] as string;
    if (!ref.startsWith('#/')) return obj;
    if (seenRefs.has(ref)) {
      return { $circularRef: ref, type: refLabel(ref) };
    }
    const target = resolvePointer(rootDoc, ref.slice(2));
    if (!target || typeof target !== 'object') {
      addWarning(`Unresolved $ref "${ref}".`);
      return { $unresolvedRef: ref };
    }
    const nextSeen = new Set(seenRefs);
    nextSeen.add(ref);
    const resolved = resolveSchemaTreeSafe(target, rootDoc, nextSeen, addWarning, depth + 1);
    if (resolved && typeof resolved === 'object' && !Array.isArray(resolved)) {
      const siblings: Record<string, unknown> = Object.create(null);
      for (const [k, v] of Object.entries(obj)) {
        if (k !== '$ref') siblings[k] = v;
      }
      return { ...(resolved as Record<string, unknown>), ...siblings };
    }
    return resolved;
  }

  const out: Record<string, unknown> = Object.create(null);
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const propsOut: Record<string, unknown> = Object.create(null);
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        propsOut[pk] = resolveSchemaTreeSafe(pv, rootDoc, seenRefs, addWarning, depth + 1);
      }
      out[k] = propsOut;
    } else if (k === 'items' || k === 'additionalProperties') {
      out[k] = resolveSchemaTreeSafe(v, rootDoc, seenRefs, addWarning, depth + 1);
    } else if ((k === 'allOf' || k === 'oneOf' || k === 'anyOf') && Array.isArray(v)) {
      out[k] = v.map((sub) => resolveSchemaTreeSafe(sub, rootDoc, seenRefs, addWarning, depth + 1));
    } else {
      out[k] = v;
    }
  }
  return out;
}

function formatSchemaTypeLabel(
  rawSchema: unknown,
  rootDoc: unknown,
  seenRefs: Set<string>,
): string {
  if (!rawSchema || typeof rawSchema !== 'object') return 'object';
  const obj = rawSchema as Record<string, unknown>;
  if (typeof obj['$ref'] === 'string') {
    const ref = obj['$ref'] as string;
    const name = refLabel(ref);
    if (seenRefs.has(ref)) return `${name} (circular)`;
    const target = ref.startsWith('#/') ? resolvePointer(rootDoc, ref.slice(2)) : undefined;
    if (target && typeof target === 'object') {
      const tObj = target as Record<string, unknown>;
      if (tObj['type'] === 'array' && tObj['items']) {
        const nextSeen = new Set(seenRefs);
        nextSeen.add(ref);
        return `${name} (${formatSchemaTypeLabel(target, rootDoc, nextSeen)})`;
      }
    }
    return name;
  }

  if (Array.isArray(obj['oneOf']) && obj['oneOf'].length > 0) {
    return (obj['oneOf'] as unknown[]).map((s) => formatSchemaTypeLabel(s, rootDoc, seenRefs)).join(' | ');
  }
  if (Array.isArray(obj['anyOf']) && obj['anyOf'].length > 0) {
    return (obj['anyOf'] as unknown[]).map((s) => formatSchemaTypeLabel(s, rootDoc, seenRefs)).join(' | ');
  }
  if (Array.isArray(obj['allOf']) && obj['allOf'].length > 0) {
    return (obj['allOf'] as unknown[]).map((s) => formatSchemaTypeLabel(s, rootDoc, seenRefs)).join(' & ');
  }

  const schemaType = obj['type'];
  if (Array.isArray(schemaType)) return schemaType.join(' | ');
  if (schemaType === 'array') {
    const itemLabel = obj['items'] ? formatSchemaTypeLabel(obj['items'], rootDoc, seenRefs) : 'any';
    return `array<${itemLabel}>`;
  }
  if (typeof schemaType === 'string') {
    return (obj['nullable'] === true) ? `${schemaType} | null` : schemaType;
  }
  if (obj['properties']) return 'object';
  if (obj['items']) return `array<${formatSchemaTypeLabel(obj['items'], rootDoc, seenRefs)}>`;
  return 'object';
}

function extractSchemaProperties(
  schema: ResolvedSchemaObject,
  rootDoc: unknown,
  seenRefs: Set<string>,
  addWarning: (msg: string) => void,
  circularTracker: { detected: boolean },
  depth: number,
): OpenApiSchemaProperty[] {
  if (!schema?.properties || depth > 4) return [];
  const requiredList = Array.isArray(schema.required) ? schema.required : [];

  return Object.entries(schema.properties).map(([propName, rawProp]) => {
    const rawRec = (rawProp && typeof rawProp === 'object' ? rawProp : {}) as Record<string, unknown>;
    const rawRef = typeof rawRec['$ref'] === 'string' ? (rawRec['$ref'] as string) : undefined;
    const nextSeen = new Set(seenRefs);
    const isCircularDirect = Boolean(rawRef && nextSeen.has(rawRef));
    if (isCircularDirect) {
      circularTracker.detected = true;
    }

    const resolvedProp = resolveEffectiveSchema(rawProp, rootDoc, nextSeen, addWarning);
    if (resolvedProp.$circularRef) {
      circularTracker.detected = true;
    }

    if (rawRef && !isCircularDirect) {
      nextSeen.add(rawRef);
    }

    const typeLabel = formatSchemaTypeLabel(rawProp, rootDoc, seenRefs);
    let children: OpenApiSchemaProperty[] | undefined;
    if (!isCircularDirect && !resolvedProp.$circularRef && depth < 3) {
      if (resolvedProp.properties) {
        children = extractSchemaProperties(resolvedProp, rootDoc, nextSeen, addWarning, circularTracker, depth + 1);
      } else if (resolvedProp.items) {
        const itemsSchema = resolveEffectiveSchema(resolvedProp.items, rootDoc, nextSeen, addWarning);
        if (itemsSchema.$circularRef) {
          circularTracker.detected = true;
        } else if (itemsSchema.properties) {
          children = extractSchemaProperties(itemsSchema, rootDoc, nextSeen, addWarning, circularTracker, depth + 1);
        }
      }
    }

    return {
      name: propName,
      type: typeLabel,
      format: resolvedProp.format,
      description: resolvedProp.description,
      required: requiredList.includes(propName),
      nullable: Boolean((resolvedProp as unknown as Record<string, unknown>)['nullable']),
      enum: resolvedProp.enum,
      example: resolvedProp.example ?? (resolvedProp as unknown as Record<string, unknown>)['default'],
      circularRef: resolvedProp.$circularRef ?? (isCircularDirect ? rawRef : undefined),
      children: children && children.length > 0 ? children : undefined,
    };
  });
}

// ---------------------------------------------------------------------------
// Built-in Simple Sample OpenAPI Specification
// ---------------------------------------------------------------------------

export const SAMPLE_OPENAPI_SPEC = JSON.stringify({
  openapi: '3.0.3',
  info: {
    title: 'Petstore API',
    description: 'A clean sample API for managing pets, inventory, and users.',
    version: '1.0.0'
  },
  servers: [
    { url: 'https://api.petstore.io/v1', description: 'Production Server' }
  ],
  tags: [
    { name: 'pets', description: 'Operations about pets' },
    { name: 'store', description: 'Store orders and inventory' },
    { name: 'user', description: 'User account management' }
  ],
  paths: {
    '/pets': {
      get: {
        tags: ['pets'],
        summary: 'List all pets',
        parameters: [
          { name: 'limit', in: 'query', description: 'Number of items to return', required: false, schema: { type: 'integer', default: 20 } },
          { name: 'status', in: 'query', description: 'Pet status filter', required: false, schema: { type: 'string', enum: ['available', 'pending', 'sold'], default: 'available' } }
        ],
        responses: {
          '200': {
            description: 'List of pets',
            content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Pet' } } } }
          }
        }
      },
      post: {
        tags: ['pets'],
        summary: 'Create a new pet',
        security: [{ bearerAuth: [] }],
        requestBody: {
          description: 'Pet data to create',
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } }
        },
        responses: {
          '201': { description: 'Pet created successfully' },
          '400': { description: 'Invalid input' }
        }
      }
    },
    '/pets/{petId}': {
      get: {
        tags: ['pets'],
        summary: 'Get pet by ID',
        parameters: [
          { name: 'petId', in: 'path', required: true, description: 'ID of the pet', schema: { type: 'integer', example: 10 } }
        ],
        responses: {
          '200': { description: 'Pet details', content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } } },
          '404': { description: 'Pet not found' }
        }
      },
      delete: {
        tags: ['pets'],
        summary: 'Delete a pet',
        security: [{ apiKey: [] }],
        parameters: [
          { name: 'petId', in: 'path', required: true, description: 'ID of the pet', schema: { type: 'integer', example: 10 } }
        ],
        responses: {
          '204': { description: 'Pet deleted successfully' },
          '404': { description: 'Pet not found' }
        }
      }
    },
    '/store/inventory': {
      get: {
        tags: ['store'],
        summary: 'Get store inventory',
        responses: {
          '200': { description: 'Inventory counts by status' }
        }
      }
    },
    '/user/login': {
      get: {
        tags: ['user'],
        summary: 'Login user',
        parameters: [
          { name: 'username', in: 'query', required: true, schema: { type: 'string', example: 'johndoe' } },
          { name: 'password', in: 'query', required: true, schema: { type: 'string', example: 'secret123' } }
        ],
        responses: {
          '200': { description: 'Login successful' }
        }
      }
    }
  },
  components: {
    schemas: {
      Pet: {
        type: 'object',
        required: ['name', 'category'],
        properties: {
          id: { type: 'integer', format: 'int64', example: 10 },
          name: { type: 'string', example: 'Buddy' },
          category: { type: 'string', example: 'Dogs' },
          status: { type: 'string', enum: ['available', 'pending', 'sold'], example: 'available' }
        }
      }
    }
  }
}, null, 2);
