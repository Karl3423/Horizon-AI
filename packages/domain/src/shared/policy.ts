/**
 * Base type for authorization policies (Resource + Actor → boolean).
 * Used by the application layer to gate use-case execution.
 */
export interface Policy<TActor, TResource> {
  can(actor: TActor, resource: TResource): boolean;
}
