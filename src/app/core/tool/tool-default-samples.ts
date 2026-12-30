/**
 * Lightweight default sample payloads shared by tool-state-defaults and engines.
 * Kept free of engine/library imports so tool-state-defaults stays out of heavy chunks.
 */

export const DEFAULT_YAML_SAMPLE_NAME = 'App Config';

export const DEFAULT_YAML_SAMPLE_JSON = JSON.stringify(
  {
    appName: 'payment-gateway',
    environment: 'production',
    port: 8080,
    logging: {
      level: 'info',
      format: 'json',
      enableTracing: true,
    },
    database: {
      host: 'db.prod.internal',
      port: 5432,
      name: 'payments',
      ssl: true,
      poolSize: 20,
    },
    features: {
      instantSettlement: true,
      cryptoSupport: false,
      maxRetryAttempts: 3,
    },
    allowedOrigins: ['https://app.example.com', 'https://admin.example.com'],
  },
  null,
  2,
);

export const DEFAULT_CSV_SAMPLE_NAME = 'Users Directory';

export const DEFAULT_CSV_SAMPLE_JSON = JSON.stringify(
  [
    {
      id: 1,
      name: 'Lovelace, Ada',
      email: 'ada@analytical.org',
      meta: { role: 'admin', active: true },
    },
    {
      id: 2,
      name: 'Hopper, Grace',
      email: 'grace@compiler.org',
      meta: { role: 'maintainer', active: true },
    },
    {
      id: 3,
      name: 'Turing, Alan',
      email: 'alan@bletchley.org',
      meta: { role: 'researcher', active: false },
    },
  ],
  null,
  2,
);

export const SAMPLE_JSON_TO_SQL = JSON.stringify(
  [
    {
      id: 1,
      username: 'ada_lovelace',
      email: 'ada@analytical.org',
      isActive: true,
      balance: 250.75,
      notes: null,
    },
    {
      id: 2,
      username: 'grace_hopper',
      email: 'grace@compiler.org',
      isActive: false,
      balance: 180.0,
      notes: "Quoted 'text' sample",
    },
  ],
  null,
  2,
);

export const SAMPLE_SQL_TO_JSON_INPUT = [
  'Id\tUsername\tEmail\tBalance\tIsActive\tNotes',
  '1\tada_lovelace\tada@analytical.org\t250.75\ttrue\tNULL',
  '2\tgrace_hopper\tgrace@compiler.org\t180\tfalse\t',
  '3\talan_turing\talan@bletchley.org\t0\tTRUE\tPioneer',
].join('\n');

export const SAMPLE_OPENAPI_SPEC = JSON.stringify(
  {
    openapi: '3.0.3',
    info: {
      title: 'Petstore API',
      description: 'A clean sample API for managing pets, inventory, and users.',
      version: '1.0.0',
    },
    servers: [
      { url: 'https://api.petstore.io/v1', description: 'Production Server' },
    ],
    tags: [
      { name: 'pets', description: 'Operations about pets' },
      { name: 'store', description: 'Store orders and inventory' },
      { name: 'user', description: 'User account management' },
    ],
    paths: {
      '/pets': {
        get: {
          tags: ['pets'],
          summary: 'List all pets',
          parameters: [
            {
              name: 'limit',
              in: 'query',
              description: 'Number of items to return',
              required: false,
              schema: { type: 'integer', default: 20 },
            },
            {
              name: 'status',
              in: 'query',
              description: 'Pet status filter',
              required: false,
              schema: {
                type: 'string',
                enum: ['available', 'pending', 'sold'],
                default: 'available',
              },
            },
          ],
          responses: {
            '200': {
              description: 'List of pets',
              content: {
                'application/json': {
                  schema: { type: 'array', items: { $ref: '#/components/schemas/Pet' } },
                },
              },
            },
          },
        },
        post: {
          tags: ['pets'],
          summary: 'Create a new pet',
          security: [{ bearerAuth: [] }],
          requestBody: {
            description: 'Pet data to create',
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/Pet' } },
            },
          },
          responses: {
            '201': { description: 'Pet created successfully' },
            '400': { description: 'Invalid input' },
          },
        },
      },
      '/pets/{petId}': {
        get: {
          tags: ['pets'],
          summary: 'Get pet by ID',
          parameters: [
            {
              name: 'petId',
              in: 'path',
              required: true,
              description: 'ID of the pet',
              schema: { type: 'integer', example: 10 },
            },
          ],
          responses: {
            '200': {
              description: 'Pet details',
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/Pet' } },
              },
            },
            '404': { description: 'Pet not found' },
          },
        },
        delete: {
          tags: ['pets'],
          summary: 'Delete a pet',
          security: [{ apiKey: [] }],
          parameters: [
            {
              name: 'petId',
              in: 'path',
              required: true,
              description: 'ID of the pet',
              schema: { type: 'integer', example: 10 },
            },
          ],
          responses: {
            '204': { description: 'Pet deleted successfully' },
            '404': { description: 'Pet not found' },
          },
        },
      },
      '/store/inventory': {
        get: {
          tags: ['store'],
          summary: 'Get store inventory',
          responses: {
            '200': { description: 'Inventory counts by status' },
          },
        },
      },
      '/user/login': {
        get: {
          tags: ['user'],
          summary: 'Login user',
          parameters: [
            {
              name: 'username',
              in: 'query',
              required: true,
              schema: { type: 'string', example: 'johndoe' },
            },
            {
              name: 'password',
              in: 'query',
              required: true,
              schema: { type: 'string', example: 'secret123' },
            },
          ],
          responses: {
            '200': { description: 'Login successful' },
          },
        },
      },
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
            status: {
              type: 'string',
              enum: ['available', 'pending', 'sold'],
              example: 'available',
            },
          },
        },
      },
    },
  },
  null,
  2,
);
