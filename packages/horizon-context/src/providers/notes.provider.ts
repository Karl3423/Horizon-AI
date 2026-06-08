import { StubProvider } from './base-stub.js';

export class NotesContextProvider extends StubProvider {
  readonly id = 'app.notes';
  readonly displayName = 'Notes';
  readonly description = 'Personal notes, voice memos, and quick captures';
  readonly capabilities = ['recent', 'search'] as const;
}
