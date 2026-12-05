export type AuthenticatedUser = {
  id: string;
  email: string;
  fullName: string;
};

export type AccessTokenClaims = {
  sub: string;
  sid: string;
  typ: 'access' | 'refresh';
};
