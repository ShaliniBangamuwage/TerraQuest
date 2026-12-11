import { deduplicateMutations, isLocationPermissionDenied, remainingBudget, sumExpenses } from './travelUtils';

describe('travel utilities', () => {
  it('calculates expense totals and remaining budget', () => {
    expect(sumExpenses([
      { amount: 12.5, currency: 'USD' },
      { amount: 7.25, currency: 'USD' },
    ])).toBe(19.75);
    expect(remainingBudget(100, [
      { amount: 35, currency: 'USD' },
      { amount: 10, currency: 'USD' },
    ])).toBe(55);
  });

  it('deduplicates mutation queue entries by id', () => {
    expect(deduplicateMutations([{ id: 'a' }, { id: 'a' }, { id: 'b' }])).toEqual([{ id: 'a' }, { id: 'b' }]);
  });

  it('treats denied and undetermined location access as unavailable', () => {
    expect(isLocationPermissionDenied('denied')).toBe(true);
    expect(isLocationPermissionDenied('undetermined')).toBe(true);
    expect(isLocationPermissionDenied('granted')).toBe(false);
  });
});
