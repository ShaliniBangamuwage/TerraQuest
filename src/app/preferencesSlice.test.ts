import { preferencesReducer, setThemePreference } from './preferencesSlice';

describe('preferences reducer', () => {
  it('defaults to the system appearance and accepts explicit theme choices', () => {
    const initial = preferencesReducer(undefined, { type: 'init' });
    expect(initial.theme).toBe('system');

    expect(preferencesReducer(initial, setThemePreference('dark')).theme).toBe('dark');
    expect(preferencesReducer(initial, setThemePreference('light')).theme).toBe('light');
  });
});
