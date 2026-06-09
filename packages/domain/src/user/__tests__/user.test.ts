import { describe, expect, it } from 'vitest';
import { DomainError } from '../../errors.js';
import { User } from '../user.js';

describe('User aggregate', () => {
  it('lowercases email and starts as active', () => {
    const u = User.register({
      email: 'A@B.com',
      hashedPassword: 'x',
    });
    expect(u.email.value).toBe('a@b.com');
    expect(u.isActive).toBe(true);
  });

  it('rejects malformed email', () => {
    expect(() => User.register({ email: 'no-at-sign', hashedPassword: null })).toThrow(DomainError);
  });

  it('emits user.registered domain event', () => {
    const u = User.register({ email: 'b@c.de', hashedPassword: null });
    const events = u.pullEvents();
    expect(events[0]?.type).toBe('user.registered');
  });
});
