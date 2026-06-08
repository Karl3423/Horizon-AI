import { StubProvider } from './base-stub.js';

export class TasksContextProvider extends StubProvider {
  readonly id = 'app.tasks';
  readonly displayName = 'Tasks';
  readonly description = 'Open to-dos, due dates, and projects';
  readonly capabilities = ['open', 'overdue', 'search'] as const;
}
