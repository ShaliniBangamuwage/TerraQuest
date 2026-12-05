import type { RestCountry } from '../../services/api/restCountries';

export function isFavourite(items: RestCountry[], countryCode: string): boolean {
  return items.some(item => item.cca3 === countryCode);
}

export function applyFavouriteToggle(
  items: RestCountry[],
  country: RestCountry,
  shouldAdd: boolean,
): RestCountry[] {
  if (shouldAdd) {
    return isFavourite(items, country.cca3) ? items : [...items, country];
  }
  return items.filter(item => item.cca3 !== country.cca3);
}
