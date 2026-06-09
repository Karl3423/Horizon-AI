import { LoginRequestSchema, RegisterRequestSchema } from '@horizon/shared-types';
import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container.js';
import { validateBody } from '../middleware/validate.js';

export function authRoutes(c: Container): Router {
  const r = Router();

  r.post('/register', validateBody(RegisterRequestSchema), async (req, res, next) => {
    const result = await c.useCases.register.execute(req.body);
    if (!result.ok) return next(result.error);
    res.status(201).json(result.value);
  });

  r.post('/login', validateBody(LoginRequestSchema), async (req, res, next) => {
    const result = await c.useCases.login.execute({
      ...req.body,
      ...(req.ip && { ipAddress: req.ip }),
      ...(req.headers['user-agent'] && { userAgent: req.headers['user-agent'] as string }),
    });
    if (!result.ok) return next(result.error);
    res.json(result.value);
  });

  r.post(
    '/refresh',
    validateBody(z.object({ refreshToken: z.string().min(1) })),
    async (req, res, next) => {
      const result = await c.useCases.refresh.execute(req.body);
      if (!result.ok) return next(result.error);
      res.json(result.value);
    },
  );

  r.post(
    '/logout',
    validateBody(
      z.object({
        refreshToken: z.string().optional(),
        sessionId: z.string().optional(),
      }),
    ),
    async (req, res, next) => {
      const result = await c.useCases.logout.execute(req.body);
      if (!result.ok) return next(result.error);
      res.json(result.value);
    },
  );

  return r;
}
