import { describe, it, expect } from 'vitest';
import { diffOpenApiSpecs } from './openapi-diff-engine';

describe('openapi-diff-engine', () => {
  const baseSpec = JSON.stringify({
    openapi: '3.0.3',
    info: { title: 'Orders API', version: '1.0.0' },
    paths: {
      '/orders': {
        get: {
          summary: 'List orders',
          parameters: [
            { name: 'status', in: 'query', required: false, schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'OK' } },
        },
        delete: {
          summary: 'Delete orders',
          responses: { '204': { description: 'Deleted' } },
        },
      },
    },
    components: {
      schemas: {
        Order: {
          type: 'object',
          required: ['id'],
          properties: {
            id: { type: 'integer' },
            total: { type: 'number' },
          },
        },
      },
    },
  });

  const targetSpecYaml = `
openapi: 3.0.3
info:
  title: Orders API
  version: 2.0.0
paths:
  /orders:
    get:
      summary: List orders
      parameters:
        - name: status
          in: query
          required: true
          schema:
            type: string
        - name: page
          in: query
          required: false
          schema:
            type: integer
      responses:
        '200':
          description: OK
  /orders/{id}:
    get:
      summary: Get single order
      responses:
        '200':
          description: OK
components:
  schemas:
    Order:
      type: object
      required: [id, currency]
      properties:
        id:
          type: integer
        total:
          type: string
        currency:
          type: string
`;

  it('detects breaking and non-breaking endpoint, parameter, and schema changes across JSON and YAML', () => {
    const result = diffOpenApiSpecs(baseSpec, targetSpecYaml);

    expect(result.baseVersion).toBe('1.0.0');
    expect(result.targetVersion).toBe('2.0.0');
    expect(result.breakingCount).toBeGreaterThanOrEqual(3); // DELETE /orders removed, status became required, Order schema breaking
    expect(result.nonBreakingCount).toBeGreaterThanOrEqual(2); // GET /orders/{id} added, optional page param added

    expect(result.changes.some((c) => c.target === 'DELETE /orders' && c.impact === 'breaking')).toBe(true);
    expect(result.changes.some((c) => c.target === 'GET /orders/{id}' && c.kind === 'added')).toBe(true);
    expect(result.changes.some((c) => c.target === 'Schema: Order' && c.impact === 'breaking')).toBe(true);
  });

  it('detects nested schema, enum, format, array items, security, and circular ref changes accurately', () => {
    const v1 = JSON.stringify({
      openapi: '3.0.3',
      info: { title: 'Shop API', version: '1.0.0' },
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        },
        schemas: {
          Order: {
            type: 'object',
            required: ['id'],
            properties: {
              id: { type: 'integer', format: 'int32' },
              status: { type: 'string', enum: ['pending', 'paid', 'shipped'] },
              address: {
                type: 'object',
                required: ['city'],
                properties: {
                  city: { type: 'string' },
                  zip: { type: 'string' },
                },
              },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { sku: { type: 'string' } },
                },
              },
              parent: { $ref: '#/components/schemas/Order' },
            },
          },
        },
      },
      paths: {
        '/orders': {
          post: {
            requestBody: {
              required: true,
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Order' } },
              },
            },
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': { schema: { $ref: '#/components/schemas/Order' } },
                },
              },
            },
          },
        },
      },
    });

    const v2 = JSON.stringify({
      openapi: '3.0.3',
      info: { title: 'Shop API', version: '2.0.0' },
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'Opaque' },
          apiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key' },
        },
        schemas: {
          Order: {
            type: 'object',
            required: ['id'],
            properties: {
              id: { type: 'integer', format: 'int64' },
              status: { type: 'string', enum: ['pending', 'paid'] },
              address: {
                type: 'object',
                required: ['city', 'zip'],
                properties: {
                  city: { type: 'string' },
                  zip: { type: 'string' },
                },
              },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { sku: { type: 'integer' } },
                },
              },
              parent: { $ref: '#/components/schemas/Order' },
            },
          },
        },
      },
      paths: {
        '/orders': {
          post: {
            security: [{ bearerAuth: [] }],
            requestBody: {
              required: true,
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Order' } },
              },
            },
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': { schema: { $ref: '#/components/schemas/Order' } },
                },
              },
            },
          },
        },
      },
    });

    const diff = diffOpenApiSpecs(v1, v2);
    const schemaMod = diff.changes.find((c) => c.target === 'Schema: Order');
    expect(schemaMod).toBeDefined();
    expect(schemaMod!.impact).toBe('breaking');
    expect(schemaMod!.details.some((d) => d.includes('Order.id: format changed (int32 -> int64)'))).toBe(true);
    expect(schemaMod!.details.some((d) => d.includes('Order.status: removed enum value(s)'))).toBe(true);
    expect(schemaMod!.details.some((d) => d.includes('"Order.address.zip" became required'))).toBe(true);
    expect(schemaMod!.details.some((d) => d.includes('Order.items[].sku: type changed (string -> integer)'))).toBe(true);

    expect(diff.changes.some((c) => c.category === 'security' && c.target === 'Security Scheme: bearerAuth' && c.impact === 'breaking')).toBe(true);
    expect(diff.changes.some((c) => c.category === 'security' && c.target === 'Security Scheme: apiKeyAuth' && c.impact === 'non-breaking')).toBe(true);
    expect(diff.changes.some((c) => c.category === 'security' && c.target === 'POST /orders' && c.impact === 'breaking')).toBe(true);
  });
});

