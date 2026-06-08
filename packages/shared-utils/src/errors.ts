/**
 * Hierarchy of well-typed errors used across all layers.
 * Concrete subclasses live in domain/application/infrastructure packages.
 */

export type ErrorCode =
  | 'UNKNOWN'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'UPSTREAM_ERROR'
  | 'SANDBOX_ERROR'
  | 'AI_PROVIDER_ERROR'
  | 'TOOL_ERROR'
  | 'INTERNAL';

export interface SerializedError {
  readonly name: string;
  readonly code: ErrorCode;
  readonly message: string;
  readonly statusCode: number;
  readonly cause?: unknown;
  readonly meta?: Record<string, unknown>;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly meta?: Record<string, unknown>;
  override readonly cause?: unknown;

  constructor(
    message: string,
    opts: {
      code?: ErrorCode;
      statusCode?: number;
      cause?: unknown;
      meta?: Record<string, unknown>;
    } = {},
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = opts.code ?? 'INTERNAL';
    this.statusCode = opts.statusCode ?? 500;
    this.cause = opts.cause;
    this.meta = opts.meta;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  toJSON(): SerializedError {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
      ...(this.cause !== undefined && { cause: serializeCause(this.cause) }),
      ...(this.meta && { meta: this.meta }),
    };
  }
}

function serializeCause(cause: unknown): unknown {
  if (cause instanceof Error) {
    return { name: cause.name, message: cause.message };
  }
  return cause;
}

export class ValidationError extends AppError {
  constructor(message: string, meta?: Record<string, unknown>) {
    super(message, { code: 'VALIDATION_ERROR', statusCode: 400, ...(meta && { meta }) });
  }
}
export class NotFoundError extends AppError {
  constructor(resource: string, id?: string) {
    super(`${resource} not found${id ? `: ${id}` : ''}`, {
      code: 'NOT_FOUND',
      statusCode: 404,
    });
  }
}
export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(message, { code: 'UNAUTHORIZED', statusCode: 401 });
  }
}
export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(message, { code: 'FORBIDDEN', statusCode: 403 });
  }
}
export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, { code: 'CONFLICT', statusCode: 409 });
  }
}
export class RateLimitError extends AppError {
  constructor(message = 'Rate limit exceeded', retryAfterSec?: number) {
    super(message, {
      code: 'RATE_LIMITED',
      statusCode: 429,
      ...(retryAfterSec !== undefined && { meta: { retryAfterSec } }),
    });
  }
}
export class TimeoutError extends AppError {
  constructor(message = 'Operation timed out') {
    super(message, { code: 'TIMEOUT', statusCode: 504 });
  }
}
export class UpstreamError extends AppError {
  constructor(provider: string, message: string, cause?: unknown) {
    super(`Upstream ${provider}: ${message}`, {
      code: 'UPSTREAM_ERROR',
      statusCode: 502,
      ...(cause !== undefined && { cause }),
    });
  }
}

export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (e instanceof Error) return new AppError(e.message, { cause: e });
  return new AppError('Unknown error', { cause: e });
}
