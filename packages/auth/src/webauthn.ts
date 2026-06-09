import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';

/**
 * Thin wrapper around @simplewebauthn/server to ease wiring later.
 * The repository persistence (`WebauthnCredential` Prisma model) is
 * already in place. Endpoints will be added under /auth/webauthn/*.
 */

export interface WebauthnConfig {
  readonly rpName: string;
  readonly rpId: string;
  readonly origin: string;
}

export class WebauthnService {
  constructor(private readonly cfg: WebauthnConfig) {}

  beginRegistration(input: {
    userId: string;
    userEmail: string;
    excludeCredentials?: Array<{ id: Uint8Array; transports?: string[] }>;
  }): ReturnType<typeof generateRegistrationOptions> {
    return generateRegistrationOptions({
      rpName: this.cfg.rpName,
      rpID: this.cfg.rpId,
      userName: input.userEmail,
      userID: new TextEncoder().encode(input.userId),
      attestationType: 'none',
      excludeCredentials: input.excludeCredentials?.map((c) => ({
        id: Buffer.from(c.id).toString('base64url'),
        transports: c.transports as never,
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });
  }

  verifyRegistration(input: {
    response: Parameters<typeof verifyRegistrationResponse>[0]['response'];
    expectedChallenge: string;
  }) {
    return verifyRegistrationResponse({
      response: input.response,
      expectedChallenge: input.expectedChallenge,
      expectedOrigin: this.cfg.origin,
      expectedRPID: this.cfg.rpId,
    });
  }

  beginAuthentication(input?: {
    allowCredentials?: Array<{ id: Uint8Array; transports?: string[] }>;
  }): ReturnType<typeof generateAuthenticationOptions> {
    return generateAuthenticationOptions({
      rpID: this.cfg.rpId,
      userVerification: 'preferred',
      allowCredentials: input?.allowCredentials?.map((c) => ({
        id: Buffer.from(c.id).toString('base64url'),
        transports: c.transports as never,
      })),
    });
  }

  verifyAuthentication(input: {
    response: Parameters<typeof verifyAuthenticationResponse>[0]['response'];
    expectedChallenge: string;
    credential: { id: Uint8Array; publicKey: Uint8Array; counter: number };
  }) {
    return verifyAuthenticationResponse({
      response: input.response,
      expectedChallenge: input.expectedChallenge,
      expectedOrigin: this.cfg.origin,
      expectedRPID: this.cfg.rpId,
      credential: {
        id: Buffer.from(input.credential.id).toString('base64url'),
        publicKey: input.credential.publicKey,
        counter: input.credential.counter,
      },
    });
  }
}
