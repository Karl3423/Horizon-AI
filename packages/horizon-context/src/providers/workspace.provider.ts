import { StubProvider } from './base-stub.js';

export class WorkspaceContextProvider extends StubProvider {
  readonly id = 'app.workspace';
  readonly displayName = 'Workspace';
  readonly description = 'Docs, sheets, and slides across your workspace';
  readonly capabilities = ['recent', 'search', 'shared'] as const;
}
