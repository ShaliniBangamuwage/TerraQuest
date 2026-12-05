import type { RestCountry } from '../../services/api/restCountries';
import { applyFavouriteToggle, isFavourite } from './favouritesUtils';

const japan: RestCountry = {
  cca3: 'JPN',
  name: { common: 'Japan', official: 'Japan' },
  region: 'Asia',
};

describe('favourites utilities', () => {
  it('adds and removes a persistent favourite without duplicates', () => {
    const added = applyFavouriteToggle([], japan, true);
    expect(isFavourite(added, 'JPN')).toBe(true);
    expect(applyFavouriteToggle(added, japan, true)).toHaveLength(1);
    expect(applyFavouriteToggle(added, japan, false)).toEqual([]);
  });
});
