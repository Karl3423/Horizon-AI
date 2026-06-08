import { StubProvider } from './base-stub.js';

export class MessengerContextProvider extends StubProvider {
  readonly id = 'app.messenger';
  readonly displayName = 'Messenger';
  readonly description = 'Recent direct messages, group chats, and unread threads';
  readonly capabilities = ['recent', 'search', 'unread'] as const;
}
