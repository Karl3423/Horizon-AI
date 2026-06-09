/**
 * Lightweight OpenAPI 3.1 specification served at `/openapi.json`.
 * Each route is documented here; the request/response schemas reference
 * the shared Zod schemas (turned into JSON Schemas via z.toJSONSchema()
 * is not yet stable in Zod 3, so we hand-curate the relevant shapes).
 */

export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'Horizon AI API',
    version: '0.1.0',
    description:
      'REST + WebSocket API for the Horizon AI autonomous agent platform. ' +
      'All endpoints (except /auth/*) require a Bearer access token.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/register': {
      post: {
        summary: 'Register a new user',
        tags: ['Auth'],
        security: [],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object' } } },
        },
        responses: { '201': { description: 'Created' } },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Login',
        tags: ['Auth'],
        security: [],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/auth/refresh': {
      post: {
        summary: 'Refresh tokens',
        tags: ['Auth'],
        security: [],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/auth/logout': {
      post: { summary: 'Logout', tags: ['Auth'], responses: { '200': { description: 'OK' } } },
    },
    '/chats': {
      get: { summary: 'List chats', tags: ['Chats'], responses: { '200': { description: 'OK' } } },
      post: {
        summary: 'Create chat',
        tags: ['Chats'],
        responses: { '201': { description: 'Created' } },
      },
    },
    '/chats/{chatId}/messages': {
      get: {
        summary: 'Get chat messages',
        tags: ['Chats'],
        responses: { '200': { description: 'OK' } },
      },
      post: {
        summary: 'Send a message (creates a Task)',
        tags: ['Chats'],
        responses: { '201': { description: 'Created' } },
      },
    },
    '/tasks': {
      get: { summary: 'List tasks', tags: ['Tasks'], responses: { '200': { description: 'OK' } } },
      post: {
        summary: 'Create a task',
        tags: ['Tasks'],
        responses: { '201': { description: 'Created' } },
      },
    },
    '/tasks/{taskId}': {
      get: {
        summary: 'Get a task by id',
        tags: ['Tasks'],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/tasks/{taskId}/cancel': {
      post: {
        summary: 'Cancel a running task',
        tags: ['Tasks'],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/files': {
      get: {
        summary: 'List my files',
        tags: ['Files'],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/files/init-upload': {
      post: {
        summary: 'Get a pre-signed URL for direct browser upload',
        tags: ['Files'],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/files/{fileId}/finalize': {
      post: {
        summary: 'Finalize an upload (verifies and records the file)',
        tags: ['Files'],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/files/{fileId}': {
      get: {
        summary: 'Get file metadata and an optional download URL',
        tags: ['Files'],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/health/live': {
      get: {
        summary: 'Liveness probe',
        tags: ['Health'],
        security: [],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/health/ready': {
      get: {
        summary: 'Readiness probe',
        tags: ['Health'],
        security: [],
        responses: { '200': { description: 'OK' } },
      },
    },
  },
} as const;
