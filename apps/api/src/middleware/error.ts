import type { LoggerPort } from '@horizon/application';
import { AppError, ValidationError } from '@horizon/shared-utils';
import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export function errorHandler(logger: LoggerPort): ErrorRequestHandler {
  return (err, req, res, _next) => {
    let appErr: AppError;
    if (err instanceof ZodError) {
      appErr = new ValidationError('Invalid request body', { issues: err.issues });
    } else if (err instanceof AppError) {
      appErr = err;
    } else if (err instanceof Error) {
      appErr = new AppError(err.message, { cause: err });
    } else {
      appErr = new AppError('Unknown error');
    }
    if (appErr.statusCode >= 500) {
      logger.error({ err: String(err), path: req.path, method: req.method }, 'request failed');
    } else {
      logger.warn({ code: appErr.code, path: req.path }, appErr.message);
    }
    res.status(appErr.statusCode).json({
      error: {
        code: appErr.code,
        message: appErr.message,
        ...(appErr.meta && { meta: appErr.meta }),
      },
    });
  };
}
