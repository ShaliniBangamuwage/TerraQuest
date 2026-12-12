import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Image, Platform, Pressable, ScrollView, StatusBar, useWindowDimensions, View, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Network from 'expo-network';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { clearAuthenticatedUser, restoreSession } from '../features/auth/authSlice';
import { loadFavourites } from '../features/favourites/favouritesSlice';
import { setThemePreference } from '../app/preferencesSlice';
import { LoginScreen, OnboardingScreen, RegisterScreen, WelcomeScreen } from '../features/auth/AuthScreens';
import { ExploreScreen, HomeScreen } from '../features/discovery/DiscoveryScreens';
import { FavouritesScreen, FavouritesTabScreen } from '../features/favourites/FavouritesScreen';
import { ProfileScreen } from '../features/profile/ProfileScreen';
import { MapScreen } from '../features/maps/MapScreen';
import { CountryDetailsScreen } from '../features/countries/CountryDetailsScreen';
import { CompareCountriesScreen } from '../features/comparison/CompareCountriesScreen';
import { TerraReelsScreen } from '../features/terraReels/TerraReelsScreen';
import { TerraMindAssistantProvider } from '../features/terraMind/TerraMindAssistantContext';
import { TerraMindAssistantHost } from '../features/terraMind/TerraMindAssistantHost';
import { useTheme } from '../theme/ThemeProvider';
import { getLayout } from '../theme/tokens';
import { LiveRadarScreen } from '../features/radar/LiveRadarScreen';
import { TripPlannerScreen, OfflinePacksScreen } from '../features/travel/TravelScreens';
import { TravelWalletScreen } from '../features/wallet/TravelWalletScreen';
import { listDestinationPacks, listSavedPlaces, syncAccountTravelRecords } from '../services/travelStorage';
import { isBackendSessionReady, onAuthenticatedSessionExpired } from '../services/api/backendApi';
import { authProviderMode } from '../services/api/authProviderMode';
import { DigitalPassportScreen, TranslatorScreen, TravelGuardianScreen } from '../features/tools/SmartToolsScreens';
import { AtlasBackground } from '../shared/components/ExpeditionUI';
import type { AppTabParamList, AuthStackParamList, RootStackParamList } from './types';
import { navigationRef } from './navigationRef';

const Stack = createNativeStackNavigator<RootStackParamList>();
const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const Tabs = createBottomTabNavigator<AppTabParamList>();

function blurHiddenWebFocus() {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof window === 'undefined') return;
  window.requestAnimationFrame(() => {
    const activeElement = document.activeElement;
    if (
      typeof HTMLElement !== 'undefined' &&
      activeElement instanceof HTMLElement &&
      activeElement.closest('[aria-hidden="true"]')
    ) {
      activeElement.blur();
    }
  });
}

const tabIcons: Record<keyof AppTabParamList, React.ComponentProps<typeof Feather>['name']> = {
  Explore: 'compass',
  TerraReels: 'film',
  Atlas: 'map',
  Favourites: 'heart',
  Profile: 'user',
};
const tabLabels: Record<keyof AppTabParamList, string> = {
  Explore: 'Explore',
  TerraReels: 'TerraReels',
  Atlas: 'Atlas',
  Favourites: 'Favourites',
  Profile: 'Profile',
};

function AuthNavigator() {
  const { colors } = useTheme();
  return (
    <AuthStack.Navigator screenOptions={{
      headerShown: false,
      contentStyle: { backgroundColor: colors.background },
    }}>
      <AuthStack.Screen name="Welcome" component={WelcomeScreen} />
      <AuthStack.Screen name="Onboarding" component={OnboardingScreen} />
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="Register" component={RegisterScreen} />
    </AuthStack.Navigator>
  );
}

function ExpeditionTabBar({ state, descriptors, navigation, insets }: BottomTabBarProps) {
  const { colors, typography, radii, spacing } = useTheme();
  const { width } = useWindowDimensions();
  const { isDesktop } = getLayout(width);
  const user = useAppSelector(value => value.auth.user);

  return (
    <View
      style={{
        width: isDesktop ? 252 : '96%',
        height: isDesktop ? '100%' : 72,
        position: isDesktop ? 'relative' : 'absolute',
        bottom: isDesktop ? undefined : Math.max(insets.bottom, spacing[8]),
        alignSelf: isDesktop ? undefined : 'center',
        paddingTop: isDesktop ? insets.top + spacing[24] : spacing[8],
        paddingBottom: isDesktop ? spacing[20] : spacing[8],
        paddingHorizontal: isDesktop ? spacing[20] : spacing[8],
        backgroundColor: colors.surface,
        borderRightWidth: isDesktop ? 1 : 0,
        borderTopWidth: isDesktop ? 0 : 1,
        borderWidth: isDesktop ? 0 : 1,
        borderColor: colors.border,
        borderRadius: isDesktop ? 0 : radii[24],
        justifyContent: 'space-between',
      }}
    >
      {isDesktop ? (
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[12], marginBottom: spacing[40] }}>
            <View style={{ width: 42, height: 42, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Image source={require('../../assets/terraquest-compass-logo.png')} resizeMode="contain" style={{ width: 38, height: 38, borderRadius: radii[12] }} />
            </View>
            <View>
              <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 17, fontWeight: '700', letterSpacing: 0.5 }}>
                TERRA<Text style={{ color: colors.accent }}>QUEST</Text>
              </Text>
              <Text style={{ color: colors.muted, fontFamily: typography.mono, fontSize: 9, letterSpacing: 1 }}>THE LIVING ATLAS</Text>
            </View>
          </View>
          <Text style={{ color: colors.muted, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1, marginBottom: spacing[12] }}>YOUR EXPEDITION</Text>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: spacing[8] }}>
            {state.routes.map((route, index) => {
              const isFocused = state.index === index;
              const options = descriptors[route.key]?.options;
              const label = tabLabels[route.name as keyof AppTabParamList];
              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityState={isFocused ? { selected: true } : {}}
                  accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
                  onPress={() => {
                    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                    if (!isFocused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
                  }}
                  style={{
                    minHeight: 52,
                    borderRadius: radii[14],
                    paddingHorizontal: spacing[16],
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing[12],
                    backgroundColor: isFocused ? colors.accentSoft : 'transparent',
                  }}
                >
                  <Feather name={tabIcons[route.name as keyof AppTabParamList]} size={19} color={isFocused ? colors.accent : colors.secondary} />
                  <Text style={{ color: isFocused ? colors.accent : colors.secondary, fontFamily: typography.body, fontWeight: isFocused ? '700' : '500', fontSize: 14 }}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={{ marginTop: spacing[24], padding: spacing[16], borderRadius: radii[20], backgroundColor: colors.elevated, gap: spacing[8] }}>
            <Feather name="map" size={18} color={colors.accent} />
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 14, fontWeight: '700' }}>Keep wandering.</Text>
            <Text style={{ color: colors.secondary, fontSize: 12, lineHeight: 18 }}>Your field notes stay with you, even when the signal fades.</Text>
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          {state.routes.map((route, index) => {
            const isFocused = state.index === index;
            const options = descriptors[route.key]?.options;
            const label = tabLabels[route.name as keyof AppTabParamList];
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={isFocused ? { selected: true } : {}}
                accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
                onPress={() => {
                  const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                  if (!isFocused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
                }}
                style={{ flex: 1, minWidth: 0, minHeight: 54, borderRadius: radii[14], alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: isFocused ? colors.accentSoft : 'transparent' }}
              >
                <Feather name={tabIcons[route.name as keyof AppTabParamList]} size={19} color={isFocused ? colors.accent : colors.secondary} />
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: isFocused ? colors.accent : colors.secondary, fontFamily: typography.body, fontSize: width < 360 ? 8 : 10, fontWeight: isFocused ? '700' : '500' }}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {isDesktop ? (
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing[16], flexDirection: 'row', alignItems: 'center', gap: spacing[12] }}>
          <View style={{ width: 38, height: 38, borderRadius: radii.pill, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="user" size={18} color={colors.accent} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ color: colors.text, fontFamily: typography.body, fontSize: 13, fontWeight: '700' }}>{user?.fullName ?? 'Explorer'}</Text>
            <Text numberOfLines={1} style={{ color: colors.secondary, fontSize: 11 }}>Field journal</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function MainTabs() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { isDesktop } = getLayout(width);
  return (
    <Tabs.Navigator
      tabBar={props => <ExpeditionTabBar {...props} />}
      screenOptions={({ route: tabRoute }) => ({
        headerShown: false,
        tabBarPosition: isDesktop ? 'left' : 'bottom',
        tabBarActiveTintColor: colors.onAccent,
        tabBarInactiveTintColor: colors.secondary,
        tabBarIcon: ({ color, size }) => <Feather name={tabIcons[tabRoute.name]} color={color} size={size} />,
        sceneStyle: {
          backgroundColor: 'transparent',
          maxWidth: isDesktop ? undefined : '100%',
          paddingTop: tabRoute.name === 'TerraReels' ? 0 : insets.top,
          paddingRight: tabRoute.name === 'TerraReels' ? 0 : insets.right,
          paddingLeft: tabRoute.name === 'TerraReels' ? 0 : insets.left,
        },
      })}
    >
      <Tabs.Screen name="Explore" component={HomeScreen} />
      <Tabs.Screen name="TerraReels" component={TerraReelsScreen} />
      <Tabs.Screen name="Atlas" component={MapScreen} />
      <Tabs.Screen name="Favourites" component={FavouritesTabScreen} />
      <Tabs.Screen name="Profile" component={ProfileScreen} />
    </Tabs.Navigator>
  );
}

export default function AppNavigator() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const { user, restoring } = useAppSelector(state => state.auth);
  const [activeRoute, setActiveRoute] = useState<string | undefined>();
  const baseTheme = isDark ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.accent,
    },
  };

  useEffect(() => {
    void dispatch(restoreSession());
  }, [dispatch]);

  useEffect(() => onAuthenticatedSessionExpired(() => {
    dispatch(clearAuthenticatedUser());
  }), [dispatch]);

  useEffect(() => {
    if (!user?.id) return;
    let initialized = false;
    let wasOffline = false;
    const synchronizeAccount = async (userId: string) => {
      if (authProviderMode !== 'backend') return;
      try {
        if (!isBackendSessionReady()) {
          const restoredUser = await dispatch(restoreSession()).unwrap();
          if (restoredUser?.id !== userId || !isBackendSessionReady()) return;
        }
        await dispatch(loadFavourites());
        await syncAccountTravelRecords(userId, true);
      } catch (error) {
        if (__DEV__) console.warn('Could not synchronize account travel records:', error);
      }
    };
    void Network.getNetworkStateAsync()
      .then(state => {
        wasOffline = state.isConnected !== true;
        initialized = true;
        if (!wasOffline) void synchronizeAccount(user.id);
      })
      .catch(error => {
        initialized = true;
        if (__DEV__) console.warn('Could not read network state for favourite synchronization:', error);
      });
    const subscription = Network.addNetworkStateListener(state => {
      const isOffline = state.isConnected !== true;
      if (initialized && wasOffline && !isOffline) {
        void synchronizeAccount(user.id);
      }
      wasOffline = isOffline;
    });
    return () => subscription.remove();
  }, [dispatch, user?.id]);

  useEffect(() => {
    const ownerId = user?.id ?? 'guest';
    void Promise.all([listSavedPlaces(ownerId), listDestinationPacks(ownerId)]).catch(error => {
      if (__DEV__) console.warn('Could not sanitize cached place data:', error);
    });
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    const key = `terraquest.theme.${user?.id ?? 'guest'}`;
    void AsyncStorage.getItem(key).then(value => {
      if (!active) return;
      if (value === 'light' || value === 'dark' || value === 'system') {
        dispatch(setThemePreference(value));
      }
    }).catch(error => {
      if (__DEV__) console.warn('Could not restore the appearance preference:', error);
    });
    return () => { active = false; };
  }, [dispatch, user?.id]);

  if (restoring) {
    return (
      <View accessibilityRole="progressbar" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: insets.top, paddingRight: insets.right, paddingBottom: insets.bottom, paddingLeft: insets.left, backgroundColor: colors.ocean }}>
        <AtlasBackground />
        <Text style={{ color: colors.text }}>Restoring your expedition…</Text>
      </View>
    );
  }

  return (
    <TerraMindAssistantProvider>
    <View style={{ flex: 1, backgroundColor: colors.ocean }}>
      {activeRoute !== 'Atlas' && activeRoute !== 'TerraReels' ? <AtlasBackground /> : null}
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <NavigationContainer
        ref={navigationRef}
        theme={navigationTheme}
        onReady={() => setActiveRoute(navigationRef.getCurrentRoute()?.name)}
        onStateChange={() => {
          setActiveRoute(navigationRef.getCurrentRoute()?.name);
          blurHiddenWebFocus();
        }}
      >
        {user ? (
          <Stack.Navigator
            screenOptions={{
              headerStyle: { backgroundColor: colors.surface },
              headerTintColor: colors.text,
              contentStyle: {
                backgroundColor: colors.background,
                paddingTop: insets.top,
                paddingRight: insets.right,
                paddingBottom: insets.bottom,
                paddingLeft: insets.left,
              },
            }}
          >
            <Stack.Screen
              name="Main"
              component={MainTabs}
              options={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
            />
            <Stack.Screen name="CountryExplorer" component={ExploreScreen} options={{ headerShown: false }} />
            <Stack.Screen name="Favourites" component={FavouritesScreen} options={{ headerShown: false }} />
            <Stack.Screen
              name="CountryDetails"
              component={CountryDetailsScreen}
              options={{
                headerShown: false,
                contentStyle: {
                  backgroundColor: colors.background,
                  paddingRight: insets.right,
                  paddingBottom: insets.bottom,
                  paddingLeft: insets.left,
                },
              }}
            />
            <Stack.Screen name="CompareCountries" component={CompareCountriesScreen} options={{ headerShown: false }} />
            <Stack.Screen name="LiveRadar" component={LiveRadarScreen} options={{ headerShown: false }} />
            <Stack.Screen name="TripPlanner" component={TripPlannerScreen} options={{ headerShown: false }} />
            <Stack.Screen name="OfflinePacks" component={OfflinePacksScreen} options={{ headerShown: false }} />
            <Stack.Screen name="TravelWallet" component={TravelWalletScreen} options={{ headerShown: false }} />
            <Stack.Screen name="Translator" component={TranslatorScreen} options={{ headerShown: false }} />
            <Stack.Screen name="TravelGuardian" component={TravelGuardianScreen} options={{ headerShown: false }} />
            <Stack.Screen name="DigitalPassport" component={DigitalPassportScreen} options={{ headerShown: false }} />
          </Stack.Navigator>
        ) : (
          <AuthNavigator />
        )}
      </NavigationContainer>
      {user ? (
        <TerraMindAssistantHost
          navigation={navigationRef}
          hideButton={activeRoute === 'TerraReels'}
        />
      ) : null}
    </View>
    </TerraMindAssistantProvider>
  );
}
