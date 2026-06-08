import { StubProvider } from './base-stub.js';

export class TravelContextProvider extends StubProvider {
  readonly id = 'app.travel';
  readonly displayName = 'Travel';
  readonly description = 'Upcoming trips, bookings, and itineraries';
  readonly capabilities = ['trips', 'bookings', 'documents'] as const;
}
