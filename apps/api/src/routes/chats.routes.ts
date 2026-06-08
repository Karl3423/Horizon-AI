import { Router } from 'express';
import { z } from 'zod';
import {
  CreateChatRequestSchema,
  SendMessageRequestSchema,
  UpdateChatRequestSchema,
} from '@horizon/shared-types';
import type { ChatId } from '@horizon/shared-utils';
import { ValidationError } from '@horizon/shared-utils';
import type { Container } from '../container.js';
import { validateBody, validateQuery, getValidatedQuery } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';

const PaginationQuery = z.object({
  limit: z.coerce.number().int().positive().max(100).optional(),
  cursor: z.string().optional(),
});

export function chatsRoutes(c: Container): Router {
  const r = Router();
  r.use(requireAuth);

  r.get('/', validateQuery(PaginationQuery), async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const q = getValidatedQuery<z.infer<typeof PaginationQuery>>(req);
    const result = await c.useCases.listChats.execute({ actor: req.actor, ...q });
    if (!result.ok) return next(result.error);
    res.json(result.value);
  });

  r.post('/', validateBody(CreateChatRequestSchema), async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const result = await c.useCases.createChat.execute({
      actor: req.actor,
      ...req.body,
    });
    if (!result.ok) return next(result.error);
    res.status(201).json(result.value);
  });

  r.get(
    '/:chatId/messages',
    validateQuery(PaginationQuery),
    async (req, res, next) => {
      if (!req.actor) return next(new ValidationError('Missing actor'));
      const q = getValidatedQuery<z.infer<typeof PaginationQuery>>(req);
      const result = await c.useCases.getMessages.execute({
        actor: req.actor,
        chatId: req.params.chatId as ChatId,
        ...q,
      });
      if (!result.ok) return next(result.error);
      res.json(result.value);
    },
  );

  r.post(
    '/:chatId/messages',
    validateBody(SendMessageRequestSchema),
    async (req, res, next) => {
      if (!req.actor) return next(new ValidationError('Missing actor'));
      const body = req.body as z.infer<typeof SendMessageRequestSchema>;
      const result = await c.useCases.sendMessage.execute({
        actor: req.actor,
        chatId: req.params.chatId as ChatId,
        text: body.content,
        ...(body.attachments && { attachments: body.attachments }),
        ...(body.modelOverride && { modelOverride: body.modelOverride }),
        ...(body.modeOverride && { modeOverride: body.modeOverride }),
      });
      if (!result.ok) return next(result.error);
      res.status(201).json(result.value);
    },
  );

  r.patch('/:chatId', validateBody(UpdateChatRequestSchema), async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const body = req.body as z.infer<typeof UpdateChatRequestSchema>;
    const result = await c.useCases.renameChat.execute({
      actor: req.actor,
      chatId: req.params.chatId as ChatId,
      title: body.title,
    });
    if (!result.ok) return next(result.error);
    res.json(result.value);
  });

  r.delete('/:chatId', async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const result = await c.useCases.deleteChat.execute({
      actor: req.actor,
      chatId: req.params.chatId as ChatId,
    });
    if (!result.ok) return next(result.error);
    res.status(204).end();
  });

  return r;
}
