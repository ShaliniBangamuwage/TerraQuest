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

  it('answers emergency and phrase questions only from downloaded user records', () => {
    const withRecords = [
      'User emergency contacts: Alex: +1-555-0100',
      'Downloaded phrases: food: Where is water? → ¿Dónde está el agua?',
    ].join('\n');
    expect(createOfflineAnswer(`Show my emergency contact\n${withRecords}`, [])).toContain('not verified public emergency services');
    expect(createOfflineAnswer(`Give me a phrase\n${withRecords}`, [])).toContain('¿Dónde está el agua?');
    expect(createOfflineAnswer('Translate hello', [])).toContain('will not invent a translation');
  });

  it('reports cached budget, places and GPS without presenting them as live', () => {
    const context = [
      'Saved trips: Japan (JPN, 2027-04-01 to 2027-04-08, budget USD 2000.00, 2 activities)',
      'Offline spending: USD 25.00; EUR 12.00. These are separate currencies; no conversion was applied.',
      'Saved places: Tokyo Museum (museum)',
      'Last known GPS: 35.67620, 139.65030, recorded 2026-12-11T09:00:00.000Z. This is not a live location fix.',
    ].join('\n');
    expect(createOfflineAnswer(`What is my budget?\n${context}`, [])).toContain('USD 25.00; EUR 12.00');
    expect(createOfflineAnswer(`Show saved places near me\n${context}`, [])).toContain('No live nearby search was performed');
    expect(createOfflineAnswer(`Where am I?\n${context}`, [])).toContain('Offline last-known position');
  });

  it('does not present place references as cached names or live nearby results', () => {
    const response = createOfflineAnswer(
      'Show saved places near me\nSaved OpenStreetMap place references: 2; provider details are not cached offline.\nLast known GPS: 35.67620, 139.65030, recorded 2026-12-11T09:00:00.000Z. This is not a live location fix.',
      [],
    );
    expect(response).toContain('Saved OpenStreetMap place references: 2');
    expect(response).toContain('No live nearby search was performed');
    expect(response).not.toContain('Tokyo Museum');
  });
});
