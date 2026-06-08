import { Router } from 'express';
import type { Container } from '../container.js';

export function healthRoutes(c: Container): Router {
  const r = Router();

  r.get('/live', (_req, res) => {
    res.json({ status: 'ok' });
  });

  r.get('/ready', async (_req, res) => {
    try {
      await c.prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'unhealthy' });
    }
  });

  return r;
}
