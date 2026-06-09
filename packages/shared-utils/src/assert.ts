export function assert(condition: unknown, message = 'Assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}

export function assertDefined<T>(
  value: T | null | undefined,
  message?: string,
): asserts value is T {
  if (value === null || value === undefined) {
    throw new Error(message ?? 'Expected value to be defined');
  }
}

export function assertNever(value: never, message = 'Unreachable code reached'): never {
  throw new Error(`${message}: ${JSON.stringify(value)}`);
}

export function exhaustive<T extends string>(value: T): never {
  throw new Error(`Unhandled discriminant: ${value}`);
}
