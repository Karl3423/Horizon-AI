import { MetricsRegistry } from '@horizon/observability';
import { getRedis } from '@horizon/queue';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Container } from './container.js';
import { authMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/error.js';
import { makeRateLimiter } from './middleware/rate-limit.js';
import { openApiDocument } from './openapi.js';
import { authRoutes } from './routes/auth.routes.js';
import { chatsRoutes } from './routes/chats.routes.js';
import { filesRoutes } from './routes/files.routes.js';
import { healthRoutes } from './routes/health.routes.js';
import { previewsRoutes } from './routes/previews.js';
import { tasksRoutes } from './routes/tasks.routes.js';

export async function createApp(c: Container): Promise<Express> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet({ crossOriginEmbedderPolicy: false }));
  app.use(
    cors({
      origin: [c.config.APP_URL, /^http:\/\/localhost:\d+$/],
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.use(authMiddleware(c.tokens));

  const limiterRedis = getRedis(c.config.REDIS_URL, c.config.REDIS_CACHE_DB);
  const userLimiter = makeRateLimiter({
    redis: limiterRedis,
    windowMs: 60_000,
    max: c.config.RATE_LIMIT_USER_PER_MINUTE,
    prefix: 'rl-user:',
  });
  const anonLimiter = makeRateLimiter({
    redis: limiterRedis,
    windowMs: 60_000,
    max: c.config.RATE_LIMIT_ANON_PER_MINUTE,
    prefix: 'rl-anon:',
  });

  app.get('/openapi.json', (_req, res) => res.json(openApiDocument));

  const metrics = new MetricsRegistry();
  app.use((req, res, next) => {
    const end = metrics.httpDuration.startTimer({ method: req.method, route: req.path });
    res.on('finish', () => {
      end({ method: req.method, route: req.path });
      metrics.httpRequests.inc({
        method: req.method,
        route: req.path,
        status: String(res.statusCode),
      });
    });
    next();
  });
  if (c.config.METRICS_ENABLED) {
    app.get('/metrics', async (_req, res) => {
      res.setHeader('Content-Type', metrics.registry.contentType);
      res.send(await metrics.render());
    });
  }

  const api = express.Router();
  api.use('/health', healthRoutes(c));
  api.use('/auth', anonLimiter, authRoutes(c));
  api.use('/chats', userLimiter, chatsRoutes(c));
  api.use('/tasks', userLimiter, tasksRoutes(c));
  api.use('/files', userLimiter, filesRoutes(c));
  // No userLimiter: an iframed preview can load dozens of static assets
  // (css/js/images) on a single page load. The previews handler itself
  // enforces per-user JWT auth and is bounded by the upstream sandbox.
  //
  // Relax the global helmet headers for this subroute so the frontend
  // (APP_URL or any localhost dev origin) can embed the preview in an
  // iframe. The default `X-Frame-Options: SAMEORIGIN` and
  // `Content-Security-Policy: frame-ancestors 'self'` would otherwise
  // cause ERR_BLOCKED_BY_RESPONSE in the browser. Per-route override
  // keeps the rest of the API locked down.
  const previewFrameAncestors = [
    "'self'",
    c.config.APP_URL,
    'http://localhost:*',
    'http://127.0.0.1:*',
  ]
    .filter(Boolean)
    .join(' ');
  api.use('/previews', (_req, res, next) => {
    res.removeHeader('X-Frame-Options');
    res.removeHeader('Cross-Origin-Opener-Policy');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Security-Policy', `frame-ancestors ${previewFrameAncestors}`);
    next();
  });
  api.use('/previews', previewsRoutes(c));

  app.use('/api/v1', api);

  app.use(errorHandler(c.logger));
  return app;
}
