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
});

