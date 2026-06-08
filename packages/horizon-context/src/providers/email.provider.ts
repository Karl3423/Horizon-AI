import { StubProvider } from './base-stub.js';

export class EmailContextProvider extends StubProvider {
  readonly id = 'app.email';
  readonly displayName = 'Email';
  readonly description = 'Inbox, sent items, and important threads';
  readonly capabilities = ['inbox', 'search', 'important'] as const;
}
