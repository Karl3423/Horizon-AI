/**
 * Base class for domain value objects.
 * Value objects are immutable and compared by structural equality.
 */
export abstract class ValueObject<T extends Record<string, unknown>> {
  protected constructor(protected readonly props: T) {
    Object.freeze(this.props);
  }

  equals(other: ValueObject<T> | null | undefined): boolean {
    if (!other) return false;
    if (other.constructor !== this.constructor) return false;
    return JSON.stringify(this.props) === JSON.stringify(other.props);
  }

  toJSON(): T {
    return { ...this.props };
  }
}
