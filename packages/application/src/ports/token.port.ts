import type { UserId } from '@horizon/shared-utils';

export interface AccessTokenClaims {
  readonly sub: UserId;
  readonly role: 'user' | 'admin' | 'system';
  readonly sid: string;
}

export interface IssuedTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly accessExpiresInSec: number;
  readonly refreshExpiresInSec: number;
}

export interface TokenServicePort {
  issueAccess(claims: AccessTokenClaims): Promise<string>;
  verifyAccess(token: string): Promise<AccessTokenClaims>;
  issueRefresh(payload: { userId: UserId; family: string }): Promise<{
    token: string;
    hash: string;
    expiresAt: Date;
  }>;
  hashRefresh(token: string): Promise<string>;
}
