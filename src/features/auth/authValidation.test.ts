import { validateLogin, validateRegistration } from './authValidation';

describe('authentication validation', () => {
  it('requires a username and a password of at least three characters', () => {
    expect(validateLogin('', 'x')).toEqual({
      username: 'Enter your username or email',
      password: 'Password must be at least 3 characters',
    });
  });

  it('validates email and matching confirmation passwords', () => {
    expect(validateRegistration({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'not-an-email',
      password: 'password',
      confirm: 'different',
    })).toMatchObject({
      email: 'Enter a valid email address',
      confirm: 'Passwords do not match',
    });
  });
});
