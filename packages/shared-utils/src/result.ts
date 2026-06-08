/**
 * Result<T, E> — explicit, exhaustive error handling without exceptions.
 *
 * Inspired by Rust's std::result::Result. Use this at every architecture
 * boundary (application use-cases, domain services, infrastructure adapters)
 * so callers must consciously handle failure paths.
 */

export type Ok<T> = { readonly ok: true; readonly value: T };
export type Err<E> = { readonly ok: false; readonly error: E };
export type Result<T, E = Error> = Ok<T> | Err<E>;

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
export const err = <E>(error: E): Err<E> => ({ ok: false, error });

export const isOk = <T, E>(r: Result<T, E>): r is Ok<T> => r.ok;
export const isErr = <T, E>(r: Result<T, E>): r is Err<E> => !r.ok;

export const unwrap = <T, E>(r: Result<T, E>): T => {
  if (!r.ok) throw new Error(`Called unwrap on Err: ${String(r.error)}`);
  return r.value;
};

export const unwrapOr = <T, E>(r: Result<T, E>, fallback: T): T => (r.ok ? r.value : fallback);

export const map = <T, U, E>(r: Result<T, E>, fn: (value: T) => U): Result<U, E> =>
  r.ok ? ok(fn(r.value)) : r;

export const mapErr = <T, E, F>(r: Result<T, E>, fn: (error: E) => F): Result<T, F> =>
  r.ok ? r : err(fn(r.error));

export const andThen = <T, U, E>(
  r: Result<T, E>,
  fn: (value: T) => Result<U, E>,
): Result<U, E> => (r.ok ? fn(r.value) : r);

export const fromPromise = async <T, E = Error>(
  promise: Promise<T>,
  mapError: (e: unknown) => E = (e) => e as E,
): Promise<Result<T, E>> => {
  try {
    return ok(await promise);
  } catch (e) {
    return err(mapError(e));
  }
};

export const combine = <T, E>(results: ReadonlyArray<Result<T, E>>): Result<T[], E> => {
  const values: T[] = [];
  for (const r of results) {
    if (!r.ok) return r;
    values.push(r.value);
  }
  return ok(values);
};
