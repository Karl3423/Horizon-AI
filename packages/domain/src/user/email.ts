import { ValueObject } from '../shared/value-object.js';
import { DomainError } from '../errors.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class Email extends ValueObject<{ value: string }> {
  private constructor(value: string) {
    super({ value });
  }

  static create(input: string): Email {
    const value = input.trim().toLowerCase();
    if (value.length === 0 || value.length > 254) {
      throw new DomainError('Email must be 1–254 characters');
    }
    if (!EMAIL_RE.test(value)) {
      throw new DomainError('Invalid email format');
    }
    return new Email(value);
  }

  get value(): string {
    return this.props.value;
  }

  override toString(): string {
    return this.props.value;
  }
}
