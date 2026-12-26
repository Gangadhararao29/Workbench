import { describe, it, expect } from 'vitest';
import {
  inspectOpenApi,
  generateCurlCommand,
  generateSampleFromSchema,
  resolvePointer,
  SAMPLE_OPENAPI_SPEC,
} from './openapi-engine';

describe('OpenAPI Engine', () => {
  it('should inspect sample Petstore OpenAPI spec correctly', () => {
    const inspection = inspectOpenApi(SAMPLE_OPENAPI_SPEC);

    expect(inspection.title).toBe('Petstore API');
    expect(inspection.version).toBe('1.0.0');
    expect(inspection.servers.length).toBeGreaterThanOrEqual(1);
    expect(inspection.endpoints.length).toBeGreaterThan(0);
    expect(inspection.schemas.length).toBeGreaterThan(0);

    // Verify endpoints
    const listPets = inspection.endpoints.find(e => e.path === '/pets' && e.method === 'GET');
    expect(listPets).toBeDefined();
    expect(listPets?.tags).toContain('pets');
    expect(listPets?.parameters.some(p => p.name === 'limit')).toBe(true);

    const createPet = inspection.endpoints.find(e => e.path === '/pets' && e.method === 'POST');
    expect(createPet).toBeDefined();
    expect(createPet?.requestBody).toBeDefined();
    expect(createPet?.security.length).toBeGreaterThan(0);
  });

  it('should generate accurate cURL commands', () => {
    const inspection = inspectOpenApi(SAMPLE_OPENAPI_SPEC);
    const getPet = inspection.endpoints.find(e => e.path === '/pets/{petId}' && e.method === 'GET');
    expect(getPet).toBeDefined();

    const curl = generateCurlCommand(getPet!, 'https://api.petstore.io/v1', { multiline: false });
    expect(curl).toContain('curl -X GET');
    expect(curl).toContain('https://api.petstore.io/v1/pets/10');

    const postPet = inspection.endpoints.find(e => e.path === '/pets' && e.method === 'POST');
    expect(postPet).toBeDefined();
    const postCurl = generateCurlCommand(postPet!, 'https://api.petstore.io/v1', { multiline: false });
    expect(postCurl).toContain('curl -X POST');
    expect(postCurl).toContain('-H "Content-Type: application/json"');
    expect(postCurl).toContain('-H "Authorization: Bearer');
    expect(postCurl).toContain('-d \'');
  });

  it('should extract schemas and property types', () => {
    const inspection = inspectOpenApi(SAMPLE_OPENAPI_SPEC);
    const petSchema = inspection.schemas.find(s => s.name === 'Pet');
    expect(petSchema).toBeDefined();
    expect(petSchema?.properties.some(p => p.name === 'name' && p.required)).toBe(true);
    expect(petSchema?.sampleJson).toContain('"name"');
  });

  it('should handle Swagger 2.0 specs with host and basePath', () => {
    const swaggerDoc = JSON.stringify({
      swagger: '2.0',
      info: { title: 'Legacy Swagger API', version: '1.0' },
      host: 'legacy.api.com',
      basePath: '/api/v1',
      schemes: ['https'],
      paths: {
        '/status': {
          get: {
            summary: 'Health check',
            responses: { '200': { description: 'OK' } }
          }
        }
      }
    });

    const result = inspectOpenApi(swaggerDoc);
    expect(result.title).toBe('Legacy Swagger API');
    expect(result.servers[0].url).toBe('https://legacy.api.com/api/v1');
    expect(result.endpoints.length).toBe(1);
    expect(result.endpoints[0].path).toBe('/status');
  });

  it('handles self-referential and mutually recursive $ref schemas without stack overflow', () => {
    const recursiveSpec = JSON.stringify({
      openapi: '3.0.3',
      info: { title: 'Tree API', version: '1.0.0' },
      paths: {
        '/nodes': {
          get: {
            responses: {
              '200': {
                description: 'Tree',
                content: { 'application/json': { schema: { $ref: '#/components/schemas/TreeNode' } } },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          TreeNode: {
            type: 'object',
            required: ['id'],
            properties: {
              id: { type: 'string', format: 'uuid' },
              parent: { $ref: '#/components/schemas/TreeNode' },
              children: { type: 'array', items: { $ref: '#/components/schemas/TreeNode' } },
            },
          },
          Author: {
            type: 'object',
            properties: {
              books: { type: 'array', items: { $ref: '#/components/schemas/Book' } },
            },
          },
          Book: {
            type: 'object',
            properties: {
              author: { $ref: '#/components/schemas/Author' },
            },
          },
        },
      },
    });

    const result = inspectOpenApi(recursiveSpec);
    expect(result.schemas).toHaveLength(3);
    const treeNode = result.schemas.find((s) => s.name === 'TreeNode');
    expect(treeNode?.hasCircularRef).toBe(true);
    expect(result.warnings.some((w) => w.includes('Circular schema reference'))).toBe(true);
    expect(() => JSON.parse(treeNode!.sampleJson)).not.toThrow();
  });

  it('does not resolve inherited prototype keys from local JSON Pointers', () => {
    expect(resolvePointer({}, 'constructor')).toBeUndefined();
    const root = JSON.parse('{"__proto__":{"safe":true}}');
    expect(resolvePointer(root, '__proto__')).toEqual({ safe: true });
  });

  it('preserves prototype-named schema properties in generated samples safely', () => {
    const schema = JSON.parse(
      '{"type":"object","properties":{"__proto__":{"type":"string"}}}',
    );
    const sample = generateSampleFromSchema(schema);

    expect(JSON.stringify(sample)).toBe('{"__proto__":"string_value"}');
    expect(Object.getPrototypeOf(sample)).toBeNull();
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('resolves allOf composition and reports clear errors for invalid specs', () => {
    const allOfSpec = `
openapi: 3.0.3
info:
  title: Composed API
  version: 1.0.0
paths: {}
components:
  schemas:
    BaseEntity:
      type: object
      required: [id]
      properties:
        id:
          type: integer
    User:
      allOf:
        - $ref: '#/components/schemas/BaseEntity'
        - type: object
          required: [email]
          properties:
            email:
              type: string
              format: email
`;
    const res = inspectOpenApi(allOfSpec);
    const user = res.schemas.find((s) => s.name === 'User');
    expect(user?.properties.map((p) => p.name)).toEqual(['id', 'email']);
    expect(user?.required).toEqual(['id', 'email']);

    expect(() => inspectOpenApi('{"foo": "bar"}')).toThrow('Missing "openapi" (3.x) or "swagger" (2.0)');
    expect(() => inspectOpenApi('')).toThrow('empty');
  });

  it('inspects large OpenAPI documents with many shared $refs smoothly', () => {
    const paths: Record<string, unknown> = {};
    for (let i = 0; i < 200; i++) {
      paths[`/items/${i}`] = {
        get: {
          tags: [`group-${i % 10}`],
          responses: {
            '200': {
              description: 'OK',
              content: { 'application/json': { schema: { $ref: '#/components/schemas/SharedItem' } } },
            },
          },
        },
      };
    }
    const largeSpec = JSON.stringify({
      openapi: '3.0.3',
      info: { title: 'Large API', version: '1.0.0' },
      paths,
      components: {
        schemas: {
          SharedItem: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              nested: { $ref: '#/components/schemas/NestedMeta' },
            },
          },
          NestedMeta: {
            type: 'object',
            properties: { createdAt: { type: 'string', format: 'date-time' } },
          },
        },
      },
    });

    const start = performance.now();
    const res = inspectOpenApi(largeSpec);
    const elapsed = performance.now() - start;
    expect(res.endpoints).toHaveLength(200);
    expect(elapsed).toBeLessThan(1000);
  });
});
