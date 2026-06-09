import {
  CalendarContextProvider,
  EmailContextProvider,
  FinanceContextProvider,
  HealthContextProvider,
  MessengerContextProvider,
  NotesContextProvider,
  PhotosContextProvider,
  SmartHomeContextProvider,
  TasksContextProvider,
  TravelContextProvider,
  WorkspaceContextProvider,
} from './providers/index.js';
import { HorizonContextRegistry } from './registry.js';

/**
 * Convenience: build a registry populated with the default 10
 * MiniApp stub providers.
 */
export function createDefaultRegistry(): HorizonContextRegistry {
  const registry = new HorizonContextRegistry({ ttlMs: 30_000, maxConcurrency: 6 });
  registry.register(new MessengerContextProvider());
  registry.register(new CalendarContextProvider());
  registry.register(new NotesContextProvider());
  registry.register(new PhotosContextProvider());
  registry.register(new TasksContextProvider());
  registry.register(new FinanceContextProvider());
  registry.register(new HealthContextProvider());
  registry.register(new SmartHomeContextProvider());
  registry.register(new TravelContextProvider());
  registry.register(new WorkspaceContextProvider());
  registry.register(new EmailContextProvider());
  return registry;
}
