import { StubProvider } from './base-stub.js';

export class CalendarContextProvider extends StubProvider {
  readonly id = 'app.calendar';
  readonly displayName = 'Calendar';
  readonly description = 'Upcoming events, meetings, and reminders';
  readonly capabilities = ['upcoming', 'past', 'search'] as const;
}
