import { StubProvider } from './base-stub.js';

export class PhotosContextProvider extends StubProvider {
  readonly id = 'app.photos';
  readonly displayName = 'Photos';
  readonly description = 'Recent photos and albums';
  readonly capabilities = ['recent', 'search', 'album'] as const;
}
