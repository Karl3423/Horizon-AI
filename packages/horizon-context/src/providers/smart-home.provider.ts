import { StubProvider } from './base-stub.js';

export class SmartHomeContextProvider extends StubProvider {
  readonly id = 'app.smarthome';
  readonly displayName = 'Smart Home';
  readonly description = 'Device states, automations, and recent events';
  readonly capabilities = ['devices', 'automations', 'events'] as const;
}
