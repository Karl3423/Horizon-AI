export type Role = 'user' | 'admin' | 'system';

/**
 * Capability-based authorization. Roles map to capability sets; policies
 * (in @horizon/application) further refine per-resource permissions.
 */
export type Capability =
  | 'chat.read'
  | 'chat.write'
  | 'chat.delete'
  | 'task.read'
  | 'task.write'
  | 'task.cancel'
  | 'file.read'
  | 'file.write'
  | 'file.delete'
  | 'admin.users'
  | 'admin.system';

const CAPS: Record<Role, ReadonlySet<Capability>> = {
  user: new Set([
    'chat.read',
    'chat.write',
    'chat.delete',
    'task.read',
    'task.write',
    'task.cancel',
    'file.read',
    'file.write',
    'file.delete',
  ]),
  admin: new Set([
    'chat.read',
    'chat.write',
    'chat.delete',
    'task.read',
    'task.write',
    'task.cancel',
    'file.read',
    'file.write',
    'file.delete',
    'admin.users',
  ]),
  system: new Set([
    'chat.read',
    'chat.write',
    'chat.delete',
    'task.read',
    'task.write',
    'task.cancel',
    'file.read',
    'file.write',
    'file.delete',
    'admin.users',
    'admin.system',
  ]),
};

export function hasCapability(role: Role, capability: Capability): boolean {
  return CAPS[role].has(capability);
}

export function requireCapability(role: Role, capability: Capability): void {
  if (!hasCapability(role, capability)) {
    throw new Error(`Role ${role} lacks capability ${capability}`);
  }
}
