import { createHmac, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import type {
  AccessTokenClaims,
  TokenServicePort,
} from '@horizon/application';
import { UnauthorizedError, type UserId } from '@horizon/shared-utils';

export interface JwtConfig {
  readonly accessSecret: string;
  readonly refreshSecret: string;
  readonly accessTtlSec: number;
  readonly refreshTtlSec: number;
  readonly issuer: string;
  readonly audience: string;
}

export class JwtTokenService implements TokenServicePort {
  private readonly accessKey: Uint8Array;
  private readonly refreshHmacKey: Buffer;

  constructor(private readonly cfg: JwtConfig) {
    this.accessKey = new TextEncoder().encode(cfg.accessSecret);
    this.refreshHmacKey = Buffer.from(cfg.refreshSecret, 'utf8');
  }

  async issueAccess(claims: AccessTokenClaims): Promise<string> {
    return await new SignJWT({ role: claims.role, sid: claims.sid })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.sub)
      .setIssuer(this.cfg.issuer)
      .setAudience(this.cfg.audience)
      .setIssuedAt()
      .setExpirationTime(`${this.cfg.accessTtlSec}s`)
      .sign(this.accessKey);
  }

  async verifyAccess(token: string): Promise<AccessTokenClaims> {
    try {
      const { payload } = await jwtVerify(token, this.accessKey, {
        issuer: this.cfg.issuer,
        audience: this.cfg.audience,
      });
      if (
        typeof payload.sub !== 'string' ||
        typeof payload.role !== 'string' ||
        typeof payload.sid !== 'string'
      ) {
        throw new UnauthorizedError('Malformed access token');
      }
      const role = payload.role as 'user' | 'admin' | 'system';
      return { sub: payload.sub as UserId, role, sid: payload.sid };
    } catch (e) {
      if (e instanceof UnauthorizedError) throw e;
      throw new UnauthorizedError('Invalid access token');
    }
  }

  async issueRefresh(payload: { userId: UserId; family: string }): Promise<{
    token: string;
    hash: string;
    expiresAt: Date;
  }> {
    const raw = randomBytes(48).toString('base64url');
    const composite = `${payload.userId}.${payload.family}.${raw}`;
    const hash = await this.hashRefresh(composite);
    const expiresAt = new Date(Date.now() + this.cfg.refreshTtlSec * 1000);
    return { token: composite, hash, expiresAt };
  }

  async hashRefresh(token: string): Promise<string> {
    return createHmac('sha256', this.refreshHmacKey).update(token).digest('hex');
  }
}
