import { StubProvider } from './base-stub.js';

export class HealthContextProvider extends StubProvider {
  readonly id = 'app.health';
  readonly displayName = 'Health';
  readonly description = 'Activity, sleep, nutrition, and vitals';
  readonly capabilities = ['daily', 'trends', 'goals'] as const;
}
