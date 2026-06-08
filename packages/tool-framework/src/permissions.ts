export type Permission =
  | 'fs.read'
  | 'fs.write'
  | 'network.egress'
  | 'sandbox.exec'
  | 'ai.complete'
  | 'ai.embed'
  | 'ai.images'
  | 'storage.read'
  | 'storage.write'
  | 'memory.read'
  | 'memory.write';

export class PermissionDeniedError extends Error {
  constructor(public readonly permission: Permission) {
    super(`Permission denied: ${permission}`);
  }
}
