import { UploadInitRequestSchema } from '@horizon/shared-types';
import type { FileId } from '@horizon/shared-utils';
import { ValidationError } from '@horizon/shared-utils';
import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container.js';
import { requireAuth } from '../middleware/auth.js';
import { getValidatedQuery, validateBody, validateQuery } from '../middleware/validate.js';

const PaginationQuery = z.object({
  limit: z.coerce.number().int().positive().max(100).optional(),
  cursor: z.string().optional(),
  source: z.enum(['all', 'generated', 'uploaded']).optional(),
});

const FinalizeBody = z.object({
  storageKey: z.string().min(1),
  name: z.string().min(1).max(255),
  sha256: z.string().length(64),
});

export function filesRoutes(c: Container): Router {
  const r = Router();
  r.use(requireAuth);

  r.get('/', validateQuery(PaginationQuery), async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const q = getValidatedQuery<z.infer<typeof PaginationQuery>>(req);
    const result = await c.useCases.listFiles.execute({ actor: req.actor, ...q });
    if (!result.ok) return next(result.error);
    res.json(result.value);
  });

  r.post('/init-upload', validateBody(UploadInitRequestSchema), async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const result = await c.useCases.initUpload.execute({
      actor: req.actor,
      ...req.body,
    });
    if (!result.ok) return next(result.error);
    res.json(result.value);
  });

  r.post('/:fileId/finalize', validateBody(FinalizeBody), async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const body = req.body as z.infer<typeof FinalizeBody>;
    const result = await c.useCases.finalizeUpload.execute({
      actor: req.actor,
      fileId: req.params.fileId as FileId,
      ...body,
    });
    if (!result.ok) return next(result.error);
    res.json(result.value);
  });

  r.get('/:fileId', async (req, res, next) => {
    if (!req.actor) return next(new ValidationError('Missing actor'));
    const result = await c.useCases.getFile.execute({
      actor: req.actor,
      fileId: req.params.fileId as FileId,
      withDownloadUrl: req.query.download === '1',
    });
    if (!result.ok) return next(result.error);
    res.json(result.value);
  });

  return r;
}
