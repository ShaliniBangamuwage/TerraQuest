import type { RestCountry } from '../../services/api/restCountries';

function normalizeCountryName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findMentionedCountries(question: string, countries: RestCountry[]): RestCountry[] {
  const normalizedQuestion = ` ${normalizeCountryName(question)} `;
  return countries
    .map(country => {
      const positions = [country.name.common, country.name.official]
        .map(normalizeCountryName)
        .filter(alias => alias.length >= 3)
        .map(alias => normalizedQuestion.indexOf(` ${alias} `))
        .filter(position => position >= 0);
      return { country, position: positions.length ? Math.min(...positions) : -1 };
    })
    .filter(match => match.position >= 0)
    .sort((left, right) => left.position - right.position)
    .map(match => match.country);
}

export function createOfflineAnswer(question: string, countries: RestCountry[]): string {
  const lower = question.toLowerCase();
  if (lower.includes('saved trips') || lower.includes('my trips') || lower.includes('downloaded destination packs')) {
    const tripContext = lower.includes('saved trips')
      ? question.split('\n').find(line => line.startsWith('Saved trips:'))?.replace('Saved trips:', '').trim()
      : null;
    const packContext = lower.includes('downloaded destination packs')
      ? question.split('\n').find(line => line.startsWith('Downloaded destination packs:'))?.replace('Downloaded destination packs:', '').trim()
      : null;
    return [
      tripContext ? `Offline trip context: ${tripContext}.` : null,
      packContext ? `Offline pack context: ${packContext}.` : null,
      'These are saved local records; no live availability or prices were checked.',
    ].filter((value): value is string => !!value).join('\n');
  }
  if (countries.length === 0) {
    return 'No cached country data is available yet. Reconnect and refresh Explore before requesting grounded recommendations.';
  }
  const mentioned = findMentionedCountries(question, countries);
  if (lower.includes('compare')) {
    if (mentioned.length === 1) {
      const country = mentioned[0];
      if (!country) return 'No cached country data is available yet. Reconnect and refresh Explore before requesting grounded recommendations.';
      return `Offline comparison: ${country.name.common} (${country.region ?? 'region unknown'}) is available from the cached catalogue. Name a second country to compare destinations; live travel details were not used.`;
    }
    const pair = mentioned.length > 1 ? mentioned.slice(0, 2) : countries.slice(0, 2);
    return `Offline comparison: ${pair.map(country => `${country.name.common} (${country.region ?? 'region unknown'})`).join(' vs ')}. These are catalogue facts only; live travel details were not used.`;
  }
  if (lower.includes('itinerary')) {
    const destination = mentioned[0] ?? countries[0];
    if (!destination) return 'No cached country data is available yet. Reconnect and refresh Explore before requesting grounded recommendations.';
    return `Offline itinerary seed for ${destination.name.common}: Day 1 orient in the destination; Day 2 explore local culture and nearby regions; Day 3 revisit a landmark or border context. Confirm opening times when you reconnect.`;
  }
  const picks = mentioned.length ? mentioned.slice(0, 3) : countries.slice(0, 3);
  return `Offline picks from your cached catalogue: ${picks.map(country => country.name.common).join(', ')}. These are deterministic suggestions, not AI-generated advice.`;
}
