import type { RestCountry } from '../../services/api/restCountries';
import { createOfflineAnswer } from './offlineAssistant';

const cached = [
  { cca3: 'JPN', name: { common: 'Japan', official: 'Japan' }, region: 'Asia' },
  { cca3: 'ITA', name: { common: 'Italy', official: 'Italy' }, region: 'Europe' },
  { cca3: 'AND', name: { common: 'Andorra', official: 'Principality of Andorra' }, region: 'Europe' },
] satisfies RestCountry[];

describe('offline TerraMind assistant', () => {
  it('clearly labels cached comparisons and does not claim live travel details', () => {
    const response = createOfflineAnswer('Compare destinations', cached);
    expect(response).toContain('Offline comparison');
    expect(response).toContain('Japan (Asia) vs Italy (Europe)');
    expect(response).toContain('live travel details were not used');
  });

  it('uses the countries named in the question instead of catalogue order', () => {
    const response = createOfflineAnswer('Compare Japan and Italy', [...cached].reverse());
    expect(response).toContain('Japan (Asia) vs Italy (Europe)');
  });

  it('seeds an offline itinerary with the named cached destination', () => {
    const response = createOfflineAnswer('Build a three-day itinerary for Japan', [...cached].reverse());
    expect(response).toContain('Offline itinerary seed for Japan');
  });

  it('asks for cached country data rather than inventing a recommendation', () => {
    expect(createOfflineAnswer('Recommend a place', [])).toContain('No cached country data is available');
  });
});
