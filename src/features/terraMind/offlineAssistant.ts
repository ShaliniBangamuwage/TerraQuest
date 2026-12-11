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
  const prompt = question.split('\n', 1)[0] ?? question;
  const lower = prompt.toLowerCase();
  const contextLine = (prefix: string) => question.split('\n').find(line => line.startsWith(prefix));
  if (lower.includes('emergency contact') || lower.includes('guardian contact')) {
    const contacts = contextLine('User emergency contacts:');
    return contacts
      ? `Offline user-configured emergency contacts: ${contacts.replace('User emergency contacts:', '').trim()}. These are personal contacts, not verified public emergency services.`
      : 'No user-configured emergency contacts are available offline. No public emergency number was inferred.';
  }
  if (lower.includes('phrase') || lower.includes('translation') || lower.includes('translate') || lower.includes('say this')) {
    const phrases = contextLine('Downloaded phrases:');
    return phrases
      ? `Offline phrases from downloaded packs: ${phrases.replace('Downloaded phrases:', '').trim()}.`
      : 'No downloaded phrase packs are available offline. I will not invent a translation.';
  }
  if (lower.includes('budget') || lower.includes('spending') || lower.includes('expense')) {
    const savedTrips = contextLine('Saved trips:');
    const spending = contextLine('Offline spending:');
    return [
      savedTrips ? `Saved local trip budgets: ${savedTrips.replace('Saved trips:', '').trim()}.` : 'No saved trip budget is available offline.',
      spending ? spending : 'No local expenses are recorded offline.',
      'Currency totals remain separate; no live exchange rate or conversion was used.',
    ].join('\n');
  }
  if (lower.includes('saved place') || lower.includes('nearby') || lower.includes('near me')) {
    const places = contextLine('Saved places:');
    const lastGps = contextLine('Last known GPS:');
    const osmReferences = contextLine('Saved OpenStreetMap place references:');
    return [
      places ? `Saved offline places: ${places.replace('Saved places:', '').trim()}.` : 'No saved places are available offline.',
      osmReferences ?? null,
      lastGps ? `${lastGps} No live nearby search was performed.` : 'No last-known GPS position is saved; no live nearby search was performed.',
    ].filter((line): line is string => !!line).join('\n');
  }
  if (lower.includes('location') || lower.includes('coordinates') || lower.includes('where am i')) {
    const lastGps = contextLine('Last known GPS:');
    return lastGps
      ? `Offline last-known position: ${lastGps.replace('Last known GPS:', '').trim()}`
      : 'No last-known GPS position is saved. Offline location cannot be inferred.';
  }
  if (lower.includes('saved trips') || lower.includes('my trips') || lower.includes('downloaded destination packs')) {
    const tripContext = lower.includes('saved trips')
      ? contextLine('Saved trips:')?.replace('Saved trips:', '').trim()
      : null;
    const packContext = lower.includes('downloaded destination packs')
      ? contextLine('Downloaded destination packs:')?.replace('Downloaded destination packs:', '').trim()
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
