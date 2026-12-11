import type { NavigatorScreenParams } from '@react-navigation/native';

export type AppTabParamList = {
  Explore: undefined;
  TerraReels: undefined;
  Atlas: undefined;
  Profile: undefined;
};

export type AuthStackParamList = {
  Welcome: undefined;
  Onboarding: undefined;
  Login: undefined;
  Register: undefined;
};

export type RootStackParamList = {
  Main: NavigatorScreenParams<AppTabParamList> | undefined;
  CountryExplorer: undefined;
  Favourites: undefined;
  CountryDetails: { countryCode: string };
  CompareCountries: undefined;
  LiveRadar: undefined;
  TripPlanner: undefined;
  OfflinePacks: undefined;
  TravelWallet: undefined;
  Translator: undefined;
  TravelGuardian: undefined;
  DigitalPassport: undefined;
  GoogleIntegrations: undefined;
};
