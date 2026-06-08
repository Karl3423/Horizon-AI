import type { Result } from '@horizon/shared-utils';
import type { AppError } from '@horizon/shared-utils';

/**
 * Base contract for every Application use case.
 * Use cases are the only entry-points the API/Workers may call into
 * for business operations. They return `Result<TOutput, AppError>` so
 * all failure modes are explicit.
 */
export interface UseCase<TInput, TOutput> {
  execute(input: TInput): Promise<Result<TOutput, AppError>>;
}

/** Identity context passed by the API to every use case. */
export interface Actor {
  readonly userId: string;
  readonly role: 'user' | 'admin' | 'system';
  readonly sessionId?: string;
}
