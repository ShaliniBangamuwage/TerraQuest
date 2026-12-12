export type AuthenticatedUser = {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
};

export type AccessTokenClaims = {
  sub: string;
  sid: string;
  typ: 'access' | 'refresh';
};
