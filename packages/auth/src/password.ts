import argon2 from 'argon2';
import type { PasswordHasherPort } from '@horizon/application';

/**
 * Argon2id-based password hasher. Parameters tuned for ~80ms on a
 * modern server core; tune via env for higher-end production hardware.
 */
export class Argon2PasswordHasher implements PasswordHasherPort {
  private readonly options: argon2.Options;

  constructor(opts: Partial<argon2.Options> = {}) {
    this.options = {
      type: argon2.argon2id,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
      hashLength: 32,
      ...opts,
    };
  }

  hash(plain: string): Promise<string> {
    return argon2.hash(plain, this.options);
  }

  async verify(plain: string, hash: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }

  needsRehash(hash: string): boolean {
    try {
      return argon2.needsRehash(hash, this.options);
    } catch {
      return true;
    }
  }
}
