import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '@horizon/shared-utils';
import type { JwtTokenService } from '@horizon/auth';
import type { Actor } from '@horizon/application';

declare module 'express-serve-static-core' {
  interface Request {
    actor?: Actor;
  }
}

export function authMiddleware(tokens: JwtTokenService) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const header = req.headers.authorization;
      if (!header?.startsWith('Bearer ')) return next();
      const token = header.slice('Bearer '.length).trim();
      if (!token) return next();
      const claims = await tokens.verifyAccess(token);
      req.actor = { userId: claims.sub, role: claims.role, sessionId: claims.sid };
      return next();
    } catch (e) {
      return next(e);
    }
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.actor) {
    next(new UnauthorizedError('Authentication required'));
    return;
  }
  next();
}
