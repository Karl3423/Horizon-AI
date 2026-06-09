import {
  type Permission,
  type Tool,
  type ToolContext,
  ToolRegistry,
  enforcePermissions,
} from '@horizon/tool-framework';

/**
 * Resolves the permissions granted to the task/context that is about to run a
 * tool. The default resolver hands out {@link DEFAULT_GRANTED_PERMISSIONS};
 * callers may supply a stricter resolver (e.g. derived from `task.context`) to
 * sandbox individual tasks without changing the runtime wiring.
 */
export type GrantedPermissionsResolver = (ctx: ToolContext) => Iterable<Permission>;

/**
 * Every permission the worker can hand to an autonomous task. Used as the
 * trusted-worker default so existing tool behavior is preserved while the
 * enforcement seam exists for per-task restriction.
 */
export const ALL_PERMISSIONS: readonly Permission[] = [
  'fs.read',
  'fs.write',
  'network.egress',
  'sandbox.exec',
  'ai.complete',
  'ai.embed',
  'ai.images',
  'storage.read',
  'storage.write',
  'memory.read',
  'memory.write',
];

/**
 * Sane default granted-permission set for worker-executed tasks. The worker is
 * trusted infrastructure, so the default grants the full operational set; the
 * enforcement layer still blocks any tool that declares a permission outside
 * whatever set a given task is granted.
 */
export const DEFAULT_GRANTED_PERMISSIONS: ReadonlySet<Permission> = new Set(ALL_PERMISSIONS);

/**
 * `ToolRegistry` that enforces declared tool permissions against the
 * permissions granted to the running task/context. `get()` returns a tool whose
 * `execute()` first calls {@link enforcePermissions}, so every code path that
 * resolves a tool through the registry (the StepRunner / PlanExecutor) is gated
 * without touching the runtime packages.
 */
export class PermissionedToolRegistry extends ToolRegistry {
  private readonly grantedFor: GrantedPermissionsResolver;

  constructor(grantedFor: GrantedPermissionsResolver = () => DEFAULT_GRANTED_PERMISSIONS) {
    super();
    this.grantedFor = grantedFor;
  }

  override get(id: string): Tool | null {
    const tool = super.get(id);
    if (!tool) return null;
    const grantedFor = this.grantedFor;
    return {
      ...tool,
      async execute(ctx: ToolContext, input: unknown) {
        enforcePermissions(tool.permissions, grantedFor(ctx));
        return tool.execute(ctx, input);
      },
    };
  }
}
