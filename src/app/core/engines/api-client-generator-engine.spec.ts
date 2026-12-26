import { describe, it, expect } from 'vitest';
import {
  extractOpenApiOperations,
  generateApiClient,
  inferDtoInterfacesFromJson,
  FRAMEWORK_OPTIONS,
  ApiGeneratorConfig,
  normalizeConfig,
} from './api-client-generator-engine';

describe('API Client Generator Engine', () => {
  it('should list all framework options', () => {
    expect(FRAMEWORK_OPTIONS.length).toBe(5);
    expect(FRAMEWORK_OPTIONS.map(f => f.id)).toContain('angular');
    expect(FRAMEWORK_OPTIONS.map(f => f.id)).toContain('react');
    expect(FRAMEWORK_OPTIONS.map(f => f.id)).toContain('vue');
    expect(FRAMEWORK_OPTIONS.map(f => f.id)).toContain('axios');
    expect(FRAMEWORK_OPTIONS.map(f => f.id)).toContain('fetch');
  });

  describe('Option Checkboxes verification', () => {
    const baseConfig: ApiGeneratorConfig = {
      framework: 'angular',
      pattern: 'full-service',
      mode: 'crud',
      method: 'GET',
      endpoint: '/api/products',
      responseType: 'ProductDto[]',
      requestBodyType: 'CreateProductDto',
      resourceName: 'Product',
      includeErrorHandling: true,
      includeCancellation: true,
      includeAuth: true,
      includeTsDoc: true,
      includePagination: true
    };

    it('Option 1: Error Handling checkbox toggles error handling code', () => {
      const withErr = generateApiClient({ ...baseConfig, includeErrorHandling: true });
      expect(withErr.clientCode).toContain('catchError(this.handleError)');
      expect(withErr.clientCode).toContain('handleError(error: HttpErrorResponse)');

      const withoutErr = generateApiClient({ ...baseConfig, includeErrorHandling: false });
      expect(withoutErr.clientCode).not.toContain('catchError(this.handleError)');
      expect(withoutErr.clientCode).not.toContain('handleError(error: HttpErrorResponse)');
    });

    it('Option 2: Cancellation (Abort) checkbox toggles abort controller / signal in Vue and React', () => {
      const vueWithCancel = generateApiClient({
        ...baseConfig,
        framework: 'vue',
        pattern: 'composable',
        includeCancellation: true
      });
      expect(vueWithCancel.clientCode).toContain('abortController');
      expect(vueWithCancel.clientCode).toContain('signal: abortController.signal');

      const vueWithoutCancel = generateApiClient({
        ...baseConfig,
        framework: 'vue',
        pattern: 'composable',
        includeCancellation: false
      });
      expect(vueWithoutCancel.clientCode).not.toContain('abortController');
      expect(vueWithoutCancel.clientCode).not.toContain('signal: abortController.signal');
    });

    it('Option 3: Auth Bearer Header checkbox toggles authorization header in code', () => {
      const withAuth = generateApiClient({
        ...baseConfig,
        framework: 'fetch',
        pattern: 'modern-fetch',
        includeAuth: true
      });
      expect(withAuth.clientCode).toContain('Authorization');
      expect(withAuth.clientCode).toContain('Bearer');

      const withoutAuth = generateApiClient({
        ...baseConfig,
        framework: 'fetch',
        pattern: 'modern-fetch',
        includeAuth: false
      });
      expect(withoutAuth.clientCode).not.toContain('Authorization');
      expect(withoutAuth.clientCode).not.toContain('Bearer');
    });

    it('Option 4: Pagination & Filters checkbox toggles query parameters & DTO interfaces', () => {
      const withPagination = generateApiClient({ ...baseConfig, includePagination: true });
      expect(withPagination.clientCode).toContain('ProductQueryParams');
      expect(withPagination.clientCode).toContain('PaginatedResult');
      expect(withPagination.dtosCode).toContain('export interface ProductQueryParams');
      expect(withPagination.dtosCode).toContain('export interface PaginatedResult');

      const withoutPagination = generateApiClient({ ...baseConfig, includePagination: false });
      expect(withoutPagination.clientCode).not.toContain('ProductQueryParams');
      expect(withoutPagination.dtosCode).not.toContain('export interface ProductQueryParams');
      expect(withoutPagination.dtosCode).not.toContain('export interface PaginatedResult');
    });

    it('Option 5: TSDoc Comments checkbox toggles JSDoc documentation comments', () => {
      const withDocs = generateApiClient({ ...baseConfig, includeCancellation: false, includeTsDoc: true });
      expect(withDocs.clientCode).toContain('/**');
      expect(withDocs.clientCode).toContain('*/');

      const withoutDocs = generateApiClient({ ...baseConfig, includeCancellation: false, includeTsDoc: false });
      expect(withoutDocs.clientCode).not.toContain('/**');
      expect(withoutDocs.clientCode).not.toContain('*/');
    });
  });

  it('should generate Vue 3 Composition API Composable for full CRUD', () => {
    const config: ApiGeneratorConfig = {
      framework: 'vue',
      pattern: 'composable',
      mode: 'crud',
      method: 'GET',
      endpoint: '/api/products',
      responseType: 'ProductDto[]',
      requestBodyType: 'CreateProductDto',
      resourceName: 'Product',
      includeErrorHandling: true,
      includeCancellation: true,
      includeAuth: true,
      includeTsDoc: true,
      includePagination: true
    };

    const result = generateApiClient(config);

    expect(result.clientCode).toContain('export function useProductApi');
    expect(result.clientCode).toContain('const items = ref<ProductDto[]>([])');
    expect(result.clientCode).toContain('const fetchAll = async');
    expect(result.clientCode).toContain('const create = async');
    expect(result.clientCode).toContain('const update = async');
    expect(result.clientCode).toContain('const remove = async');

    expect(result.dtosCode).toContain('export interface ProductDto');
    expect(result.dtosCode).toContain('export interface CreateProductDto');
    expect(result.dtosCode).toContain('export interface UpdateProductDto');
    expect(result.dtosCode).toContain('export interface ProductQueryParams');

    expect(result.testCode).toContain("describe('Product Client'");
    expect(result.usageCode).toContain('<script setup lang="ts">');
  });

  it('should generate Vue 3 Composable for single endpoint with path parameter', () => {
    const config: ApiGeneratorConfig = {
      framework: 'vue',
      pattern: 'composable',
      mode: 'single',
      method: 'GET',
      endpoint: '/api/orders/{orderId}/items/{itemId}',
      responseType: 'OrderItemDto',
      requestBodyType: 'void',
      resourceName: 'OrderItem',
      includeErrorHandling: true,
      includeCancellation: true,
      includeAuth: false,
      includeTsDoc: true,
      includePagination: false
    };

    const result = generateApiClient(config);

    expect(result.clientCode).toContain('export function useOrderItem(orderId?: string | number, itemId?: string | number)');
    expect(result.clientCode).toContain('const fetchData = async ()');
    expect(result.clientCode).toContain('/api/orders/${orderId}/items/${itemId}');
  });

  it('should generate Vue 3 Mutation Composable for single POST endpoint', () => {
    const config: ApiGeneratorConfig = {
      framework: 'vue',
      pattern: 'composable',
      mode: 'single',
      method: 'POST',
      endpoint: '/api/auth/login',
      responseType: 'AuthResponseDto',
      requestBodyType: 'LoginRequestDto',
      resourceName: 'Auth',
      includeErrorHandling: true,
      includeCancellation: false,
      includeAuth: false,
      includeTsDoc: true,
      includePagination: false
    };

    const result = generateApiClient(config);

    expect(result.clientCode).toContain('export function useAuthMutation()');
    expect(result.clientCode).toContain('const execute = async (payload: LoginRequestDto)');
    expect(result.clientCode).toContain("method: 'POST'");
  });

  it('should generate React Query v5 with queryOptions factory pattern', () => {
    const config: ApiGeneratorConfig = {
      framework: 'react',
      pattern: 'tanstack-query',
      mode: 'crud',
      method: 'GET',
      endpoint: '/api/products',
      responseType: 'ProductDto[]',
      requestBodyType: 'CreateProductDto',
      resourceName: 'Product',
      includeErrorHandling: true,
      includeCancellation: true,
      includeAuth: true,
      includeTsDoc: true,
      includePagination: true
    };

    const result = generateApiClient(config);

    expect(result.clientCode).toContain("import { queryOptions, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'");
    expect(result.clientCode).toContain('export const productsListQueryOptions');
    expect(result.clientCode).toContain('export const productDetailQueryOptions');
    expect(result.clientCode).toContain('export function useProducts(params?: ProductQueryParams)');
  });

  it('should generate SWR hooks for React', () => {
    const config: ApiGeneratorConfig = {
      framework: 'react',
      pattern: 'swr',
      mode: 'crud',
      method: 'GET',
      endpoint: '/api/products',
      responseType: 'ProductDto[]',
      requestBodyType: 'CreateProductDto',
      resourceName: 'Product',
      includeErrorHandling: true,
      includeCancellation: false,
      includeAuth: true,
      includeTsDoc: true,
      includePagination: true
    };

    const result = generateApiClient(config);

    expect(result.clientCode).toContain("import useSWR from 'swr'");
    expect(result.clientCode).toContain("import useSWRMutation from 'swr/mutation'");
    expect(result.clientCode).toContain('export function useProducts(');
    expect(result.clientCode).toContain('export function useProduct(');
    expect(result.clientCode).toContain('export function useCreateProduct()');
  });

  it('infers typed DTO interfaces when sampleJson is supplied', () => {
    const result = generateApiClient({
      framework: 'angular',
      pattern: 'full-service',
      mode: 'crud',
      method: 'GET',
      endpoint: '/api/orders',
      resourceName: 'Order',
      sampleJson: JSON.stringify({
        id: 101,
        orderNumber: 'ORD-101',
        paid: true,
        customer: { id: 7, email: 'ada@example.com' },
      }),
    });

    expect(result.dtosCode).toContain('export interface OrderDto');
    expect(result.dtosCode).toContain('orderNumber: string;');
    expect(result.dtosCode).toContain('export interface OrderCustomerDto');
    expect(result.dtosCode).toContain("export type CreateOrderRequest = Omit<OrderDto, 'id'>;");
  });

  it('does not duplicate route prefix on parameterized single-endpoint clients across frameworks', () => {
    const baseCfg: Partial<ApiGeneratorConfig> = {
      mode: 'single',
      method: 'GET',
      endpoint: '/api/users/{id}',
      resourceName: 'User',
    };

    for (const [fw, pattern] of [
      ['angular', 'full-service'],
      ['angular', 'signals-resource'],
      ['react', 'tanstack-query'],
      ['react', 'swr'],
      ['react', 'rtk-query'],
      ['axios', 'axios-client'],
      ['fetch', 'modern-fetch'],
    ] as const) {
      const generated = generateApiClient({
        ...(baseCfg as ApiGeneratorConfig),
        framework: fw,
        pattern: pattern as any,
      });
      expect(generated.clientCode).not.toContain('/api/users/api/users');
    }
  });

  it('escapes untrusted endpoint text in generated code and documentation', () => {
    const endpoint = "/api/o'hare*/\nalert(1);//";
    const generated = generateApiClient({
      framework: 'angular',
      pattern: 'service-method',
      mode: 'single',
      method: 'GET',
      endpoint,
      resourceName: 'Order',
    });

    expect(generated.clientCode).toContain(JSON.stringify(endpoint));
    expect(generated.clientCode).toContain('* /');
    expect(generated.clientCode).not.toContain('*/\nalert(1)');
  });

  it('normalizes hostile and repeated path parameter names safely', () => {
    const normalized = normalizeConfig({
      framework: 'angular',
      pattern: 'service-method',
      mode: 'single',
      method: 'GET',
      endpoint: '/api/${injected}/{user-id}/{class}/{user-id}',
      resourceName: 'Order',
    });
    const quotedBase = normalizeConfig({
      framework: 'angular',
      pattern: 'service-method',
      mode: 'single',
      method: 'GET',
      endpoint: "/api/o'hare/{id}",
      resourceName: 'Order',
    });

    expect(normalized.pathParams).toEqual(['userId', '_class']);
    expect(normalized.cleanEndpoint).toBe('/api/\\${injected}/${userId}/${_class}/${userId}');
    expect(quotedBase.baseEndpointUrl).toBe("/api/o\\'hare");
  });

  it('extracts OpenAPI operations and infers DTOs from OpenAPI JSON schemas', () => {
    const yamlSpec = `openapi: 3.0.3
info:
  title: Users API
  version: 1.0.0
paths:
  /api/users/{id}:
    get:
      summary: Get user by id
      tags: [Users]
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/User'
components:
  schemas:
    User:
      type: object
      properties:
        id:
          type: integer
        email:
          type: string
`;
    const parsed = extractOpenApiOperations(yamlSpec);
    expect(parsed.error).toBeUndefined();
    expect(parsed.operations.length).toBe(1);
    expect(parsed.operations[0].method).toBe('GET');
    expect(parsed.operations[0].path).toBe('/api/users/{id}');
    expect(parsed.operations[0].resourceName).toBe('Users');
    expect(parsed.operations[0].sampleJson).toContain('"email"');

    const schemaDtos = inferDtoInterfacesFromJson(
      JSON.stringify({
        type: 'object',
        properties: { id: { type: 'integer' }, title: { type: 'string' } },
      }),
      'Task',
    );
    expect(schemaDtos).toContain('export interface TaskDto');
    expect(schemaDtos).toContain('title: string;');
  });

  describe('Constants and separate interceptor files', () => {
    it('extracts endpoint into a constants file and retrieves it in the client', () => {
      const ngResult = generateApiClient({
        framework: 'angular',
        pattern: 'full-service',
        mode: 'crud',
        method: 'GET',
        endpoint: '/api/products',
        resourceName: 'Product',
      });
      const constFile = ngResult.files.find((f) => f.path === 'constants/product.constants.ts');
      const svcFile = ngResult.files.find((f) => f.path === 'services/product.service.ts');
      expect(constFile?.content).toBe("export const PRODUCT_API_URL = '/api/products';\n");
      expect(svcFile?.content).toContain("import { PRODUCT_API_URL } from '../constants/product.constants';");
      expect(svcFile?.content).toContain('private readonly baseUrl = PRODUCT_API_URL;');

      const reactResult = generateApiClient({
        framework: 'react',
        pattern: 'tanstack-query',
        mode: 'crud',
        method: 'GET',
        endpoint: '/api/orders',
        resourceName: 'Order',
      });
      expect(reactResult.files.find((f) => f.path === 'constants/order.constants.ts')?.content).toBe(
        "export const ORDER_API_URL = '/api/orders';\n",
      );
      expect(reactResult.files.find((f) => f.path === 'hooks/order.hooks.ts')?.content).toContain(
        'const BASE_URL = ORDER_API_URL;',
      );
    });

    it('keeps interceptors in a separate file when enabled and omits them when disabled', () => {
      const axiosWith = generateApiClient({
        framework: 'axios',
        pattern: 'axios-client',
        mode: 'crud',
        method: 'GET',
        endpoint: '/api/products',
        resourceName: 'Product',
        includeAuth: true,
        includeErrorHandling: true,
      });
      const interceptorFile = axiosWith.files.find((f) => f.path === 'interceptors/product.interceptors.ts');
      const clientFile = axiosWith.files.find((f) => f.path === 'api/product.client.ts');
      expect(interceptorFile?.content).toContain('applyProductInterceptors');
      expect(interceptorFile?.content).toContain('client.interceptors.request.use');
      expect(interceptorFile?.content).toContain('client.interceptors.response.use');
      expect(clientFile?.content).toContain("import { applyProductInterceptors } from '../interceptors/product.interceptors';");
      expect(clientFile?.content).toContain('applyProductInterceptors(this.client);');
      expect(clientFile?.content).not.toContain('this.client.interceptors.request.use');

      const axiosWithout = generateApiClient({
        framework: 'axios',
        pattern: 'axios-client',
        mode: 'crud',
        method: 'GET',
        endpoint: '/api/products',
        resourceName: 'Product',
        includeAuth: false,
        includeErrorHandling: false,
      });
      expect(axiosWithout.files.some((f) => f.folder === 'interceptors')).toBe(false);

      const ngWith = generateApiClient({
        framework: 'angular',
        pattern: 'full-service',
        mode: 'crud',
        method: 'GET',
        endpoint: '/api/products',
        resourceName: 'Product',
        includeAuth: true,
        includeErrorHandling: true,
      });
      const ngInterceptor = ngWith.files.find((f) => f.path === 'interceptors/product.interceptors.ts');
      expect(ngInterceptor?.content).toContain('authInterceptor');
      expect(ngInterceptor?.content).toContain('errorInterceptor');

      const ngWithout = generateApiClient({
        framework: 'angular',
        pattern: 'full-service',
        mode: 'crud',
        method: 'GET',
        endpoint: '/api/products',
        resourceName: 'Product',
        includeAuth: false,
        includeErrorHandling: false,
      });
      expect(ngWithout.files.some((f) => f.folder === 'interceptors')).toBe(false);
    });
  });
});
