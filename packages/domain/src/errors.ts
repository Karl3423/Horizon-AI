import { AppError } from '@horizon/shared-utils';

export class DomainError extends AppError {
  constructor(message: string, meta?: Record<string, unknown>) {
    super(message, { code: 'VALIDATION_ERROR', statusCode: 400, ...(meta && { meta }) });
  }
}

export class InvariantViolation extends DomainError {
  constructor(message: string) {
    super(`Invariant violated: ${message}`);
  }
}
