export type AuthValidationErrors = {
  username?: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  confirm?: string;
};

export function validateLogin(username: string, password: string): AuthValidationErrors {
  const errors: AuthValidationErrors = {};
  if (!username.trim()) errors.username = 'Enter your username or email';
  if (password.length < 3) errors.password = 'Password must be at least 3 characters';
  return errors;
}

export function validateRegistration(input: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirm: string;
}): AuthValidationErrors {
  const errors: AuthValidationErrors = {};
  if (!input.firstName.trim()) errors.firstName = 'First name is required';
  if (!input.lastName.trim()) errors.lastName = 'Last name is required';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
    errors.email = 'Enter a valid email address';
  }
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{10,}$/.test(input.password)) {
    errors.password = 'Use 10+ characters with uppercase, lowercase, a number, and a symbol';
  }
  if (input.confirm !== input.password) errors.confirm = 'Passwords do not match';
  return errors;
}
