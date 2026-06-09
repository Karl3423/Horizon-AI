import { type Permission, PermissionDeniedError } from './permissions.js';
import type { ToolRegistry } from './registry.js';
import type { ToolContext } from './tool.js';

/**
 * Throw `PermissionDeniedError` for the first required permission that is not
 * present in `granted`. No-op when all required permissions are granted.
 */
export function enforcePermissions(
  required: readonly Permission[],
  granted: Iterable<Permission>,
): void {
  const grantedSet = granted instanceof Set ? granted : new Set(granted);
  for (const perm of required) {
    if (!grantedSet.has(perm)) throw new PermissionDeniedError(perm);
  }
}

/**
 * Look up a tool by id, enforce its declared `permissions` against the
 * permissions granted to the current task/context, then run it. This is the
 * opt-in safe entrypoint — direct `tool.execute()` calls remain unchanged for
 * callers that perform their own gating.
 */
export async function executeTool<TOutput = unknown>(
  registry: ToolRegistry,
  ctx: ToolContext,
  id: string,
  input: unknown,
  grantedPermissions: Iterable<Permission>,
): Promise<TOutput> {
  const tool = registry.get(id);
  if (!tool) throw new Error(`Tool not found: ${id}`);
  enforcePermissions(tool.permissions, grantedPermissions);
  return (await tool.execute(ctx, input)) as TOutput;
}
