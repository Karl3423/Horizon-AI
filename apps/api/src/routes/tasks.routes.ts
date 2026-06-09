import { CreateTaskRequestSchema } from '@horizon/shared-types';
import type { ChatId, TaskId } from '@horizon/shared-utils';
import { ValidationError } from '@horizon/shared-utils';
import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container.js';
import { requireAuth } from '../middleware/auth.js';
import { getValidatedQuery, validateBody, validateQuery } from '../middleware/validate.js';

const PaginationQuery = z.object({
  limit: z.coerce.number().int().positive().max(100).optional(),
  cursor: z.string().optional(),
});

export function tasksRoutes(c: Container): Router {
  const r = Router();
  r.use(requireAuth);

  r.get('/', validateQuery(PaginationQuery), async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const q = getValidatedQuery<z.infer<typeof PaginationQuery>>(req);
    const result = await c.useCases.listTasks.execute({ actor: req.actor, ...q });
    if (!result.ok) return next(result.error);
    res.json(result.value);
  });

  r.post('/', validateBody(CreateTaskRequestSchema), async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const body = req.body as z.infer<typeof CreateTaskRequestSchema>;
    const result = await c.useCases.createTask.execute({
      actor: req.actor,
      goal: body.goal,
      ...(body.chatId && { chatId: body.chatId as ChatId }),
      ...(body.context && { context: body.context }),
    });
    if (!result.ok) return next(result.error);
    res.status(201).json(result.value);
  });

  r.get('/:taskId', async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const result = await c.useCases.getTask.execute({
      actor: req.actor,
      taskId: req.params.taskId as TaskId,
    });
    if (!result.ok) return next(result.error);
    res.json(result.value);
  });

  r.post('/:taskId/cancel', async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const result = await c.useCases.cancelTask.execute({
      actor: req.actor,
      taskId: req.params.taskId as TaskId,
    });
    if (!result.ok) return next(result.error);
    res.json(result.value);
  });

  return r;
}
