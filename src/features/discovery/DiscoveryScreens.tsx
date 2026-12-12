import { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Network from 'expo-network';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppTabParamList, RootStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { loadCachedCountries, refreshCountries } from '../countries/countriesSlice';
import { isNetworkOnline, shouldRefreshOnReconnect } from '../countries/offlineUtils';
import { loadFavourites, toggleFavourite } from '../favourites/favouritesSlice';
import type { RestCountry } from '../../services/api/restCountries';
import { BrandHeader, DestinationImage, ScreenIntro, SkeletonBlock } from '../../shared/components/ExpeditionUI';
import { useTheme } from '../../theme/ThemeProvider';
import { getLayout } from '../../theme/tokens';
import { useTerraMindAssistant } from '../terraMind/TerraMindAssistantContext';
import { trackTravelInterest } from '../../services/api/reels';

type TabProps<T extends keyof AppTabParamList> = CompositeScreenProps<
  BottomTabScreenProps<AppTabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;

export function CountryCard({
  country,
  onPress,
  compact,
}: {
  country: RestCountry;
  onPress: () => void;
  compact?: boolean;
}) {
  const { colors, radii, spacing, typography } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const { isTablet } = getLayout(screenWidth);
  const dispatch = useAppDispatch();
  const favourites = useAppSelector(state => state.favourites.items);
  const isFavourite = favourites.some(item => item.cca3 === country.cca3);

  return (
    <View
      style={{
        width: compact ? (isTablet ? 250 : 228) : undefined,
        minHeight: compact ? 278 : 246,
        borderRadius: radii[24],
        overflow: 'hidden',
        position: 'relative',
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${country.name.common} country details`}
        onPress={onPress}
        style={({ pressed }) => ({
          flex: 1,
          opacity: pressed ? 0.92 : 1,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        })}
      >
        <View style={{ height: compact ? 176 : 146, backgroundColor: colors.elevated }}>
          <DestinationImage country={country} style={{ width: '100%', height: '100%' }} />
          <View style={{ position: 'absolute', top: '35%', right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(9,13,11,0.24)' }} />
          {country.flags?.png ? (
            <Image
              accessibilityLabel={country.flags.alt ?? `Flag of ${country.name.common}`}
              source={{ uri: country.flags.png }}
              resizeMode="cover"
              style={{ position: 'absolute', top: spacing[12], left: spacing[12], width: 42, height: 28, borderRadius: radii[8], borderWidth: 1, borderColor: 'rgba(255,255,255,0.65)' }}
            />
          ) : null}
          <View style={{ position: 'absolute', left: spacing[12], bottom: spacing[12], paddingHorizontal: spacing[12], paddingVertical: spacing[8], borderRadius: radii[8], backgroundColor: 'rgba(9,13,11,0.72)' }}>
            <Text style={{ color: '#FFFFFF', fontFamily: typography.mono, fontSize: 10, letterSpacing: 0.5 }}>{country.region?.toUpperCase() ?? 'FIELD NOTES'}</Text>
          </View>
        </View>
        <View style={{ flex: 1, padding: spacing[16], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[8] }}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18, fontWeight: '700' }}>
              {country.name.common}
            </Text>
            <Text numberOfLines={1} style={{ color: colors.secondary, marginTop: spacing[4], fontSize: 12 }}>
              {country.capital?.[0] ?? country.subregion ?? 'A new place to find'}
            </Text>
          </View>
          <View style={{ width: 38, height: 38, borderRadius: radii.pill, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="arrow-up-right" size={18} color={colors.accent} />
          </View>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isFavourite ? `Remove ${country.name.common} from favourites` : `Add ${country.name.common} to favourites`}
        onPress={() => void dispatch(toggleFavourite(country))}
        style={{ position: 'absolute', zIndex: 2, top: spacing[12], right: spacing[12], width: 42, height: 42, borderRadius: radii[14], backgroundColor: 'rgba(8,12,10,0.74)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)', alignItems: 'center', justifyContent: 'center' }}
      >
        <Feather name="heart" size={19} color={isFavourite ? colors.accent : '#FFFFFF'} fill={isFavourite ? colors.accent : 'transparent'} />
      </Pressable>
    </View>
  );
}

export function HomeScreen({ navigation }: TabProps<'Explore'>) {
  const dispatch = useAppDispatch();
  const { items, refreshing, lastSyncedAt, status, error } = useAppSelector(state => state.countries);
  const auth = useAppSelector(state => state.auth);
  const { colors, spacing, typography, radii } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const [offline, setOffline] = useState(false);
  const [dayIndex, setDayIndex] = useState(0);
  const { openAssistant } = useTerraMindAssistant();

  useEffect(() => {
    let active = true;
    let cacheLoaded = false;
    let online: boolean | null = null;
    let initialRefreshStarted = false;
    const refreshWhenReady = () => {
      if (!active || !cacheLoaded || online !== true || initialRefreshStarted) return;
      initialRefreshStarted = true;
      void dispatch(refreshCountries());
    };

    void dispatch(loadCachedCountries()).finally(() => {
      cacheLoaded = true;
      refreshWhenReady();
    });
    void dispatch(loadFavourites());
    void Network.getNetworkStateAsync()
      .then(state => {
        if (!active) return;
        online = isNetworkOnline(state.isConnected, state.isInternetReachable);
        setOffline(!online);
        refreshWhenReady();
      })
      .catch(() => {
        if (active && online === null) {
          online = false;
          setOffline(true);
        }
      });
    const subscription = Network.addNetworkStateListener(event => {
      const nextOnline = isNetworkOnline(event.isConnected, event.isInternetReachable);
      if (!active) return;
      if (shouldRefreshOnReconnect(online, nextOnline)) initialRefreshStarted = false;
      online = nextOnline;
      setOffline(!nextOnline);
      refreshWhenReady();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [dispatch]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const updateDayIndex = () => {
      const now = Date.now();
      setDayIndex(Math.floor(now / 86_400_000));
      timer = setTimeout(updateDayIndex, 86_400_000 - (now % 86_400_000));
    };
    timer = setTimeout(updateDayIndex, 0);
    return () => clearTimeout(timer);
  }, []);

  const featured = items.length ? items[dayIndex % items.length] : undefined;
  const displayName = auth.user?.fullName.split(' ')[0] || 'Explorer';
  const popular = ['JPN', 'ITA', 'NZL']
    .map(code => items.find(country => country.cca3 === code))
    .filter((country): country is RestCountry => !!country)
    .slice(0, 3);
  const quickActions = [
    { title: 'Browse', detail: 'Country index', icon: 'globe', action: () => navigation.navigate('CountryExplorer') },
    { title: 'Compare', detail: 'Find your match', icon: 'layers', action: () => navigation.navigate('CompareCountries') },
    { title: 'Plan', detail: 'Ask TerraMind', icon: 'zap', action: () => openAssistant('Plan a journey using the destinations I am exploring.') },
    { title: 'Atlas', detail: 'Explore the map', icon: 'map', action: () => navigation.navigate('Atlas') },
    { title: 'Live Radar', detail: 'Places around you', icon: 'navigation', action: () => navigation.navigate('LiveRadar') },
    { title: 'My Trips', detail: 'Offline itineraries', icon: 'calendar', action: () => navigation.navigate('TripPlanner') },
    { title: 'Offline Packs', detail: 'Ready when offline', icon: 'download', action: () => navigation.navigate('OfflinePacks') },
    { title: 'Wallet', detail: 'Track trip spending', icon: 'credit-card', action: () => navigation.navigate('TravelWallet') },
    { title: 'Translator', detail: 'Phrases & translation', icon: 'message-circle', action: () => navigation.navigate('Translator') },
    { title: 'Guardian', detail: 'Safety information', icon: 'shield', action: () => navigation.navigate('TravelGuardian') },
    { title: 'Passport', detail: 'Journeys & diary', icon: 'book-open', action: () => navigation.navigate('DigitalPassport') },
  ];
  const continents = [
    ['Africa', 'compass'],
    ['Americas', 'globe'],
    ['Asia', 'sun'],
    ['Europe', 'map'],
    ['Oceania', 'navigation'],
  ] as const;
  const travelInterests = [
    ['Beaches', 'sun'],
    ['Mountains', 'triangle'],
    ['Culture', 'camera'],
    ['Wildlife', 'eye'],
    ['History', 'book-open'],
    ['City breaks', 'home'],
  ] as const;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[24], paddingBottom: 118 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void dispatch(refreshCountries())} tintColor={colors.accent} />}
    >
      <BrandHeader />
      {offline ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: radii.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.offline, paddingHorizontal: 12, paddingVertical: 8 }}>
          <Feather name="wifi-off" size={15} color={colors.offline} />
          <Text style={{ color: colors.offline, fontSize: 12, fontWeight: '700' }}>OFFLINE MODE · YOUR FIELD NOTES ARE SAFE</Text>
        </View>
      ) : null}
      <View style={{ gap: spacing[8] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 28, fontWeight: '700' }}>
          Good day, <Text style={{ color: colors.accent }}>{displayName}!</Text>
        </Text>
        <Text style={{ color: colors.secondary, lineHeight: 22 }}>Discover countries, plan journeys, and get AI-powered travel insights.</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Search countries, cities or regions"
        onPress={() => navigation.navigate('CountryExplorer')}
        style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing[12], paddingHorizontal: spacing[16], borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}
      >
        <Feather name="search" size={20} color={colors.text} />
        <Text style={{ flex: 1, color: colors.secondary }}>Search countries, cities or regions…</Text>
        <Feather name="sliders" size={18} color={colors.accent} />
      </Pressable>
      <View style={{ gap: spacing[12] }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <ScreenIntro eyebrow="Where next" title="Explore by continent" />
          <Pressable accessibilityRole="button" onPress={() => navigation.navigate('CountryExplorer')} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ color: colors.accent, fontWeight: '800' }}>View all</Text>
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing[8] }}>
          {continents.map(([continent, icon]) => {
            const count = items.filter(country => country.region === continent).length;
            return (
              <Pressable
                key={continent}
                accessibilityRole="button"
                onPress={() => navigation.navigate('CountryExplorer')}
                style={{ width: layout.isTablet ? 152 : 136, minHeight: 92, borderRadius: radii[16], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: spacing[12], justifyContent: 'space-between' }}
              >
                <View style={{ width: 34, height: 34, borderRadius: radii[12], backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Feather name={icon} size={16} color={colors.accent} />
                </View>
                <View>
                  <Text numberOfLines={1} style={{ color: colors.text, fontFamily: typography.heading, fontWeight: '700', fontSize: 13 }}>{continent}</Text>
                  <Text style={{ color: colors.secondary, fontFamily: typography.mono, fontSize: 9, marginTop: 3 }}>{count ? `${count} places` : 'Explore'}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <View style={{ gap: spacing[12] }}>
        <ScreenIntro eyebrow="Travel mood" title="Choose a feeling" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing[8] }}>
          {travelInterests.map(([interest, icon]) => (
            <Pressable
              key={interest}
              accessibilityRole="button"
              onPress={() => openAssistant(`Find destinations with a ${interest.toLowerCase()} travel experience and explain why they are suitable.`)}
              style={{ minHeight: 48, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing[16], flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <Feather name={icon} size={16} color={colors.accent} />
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>{interest}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {featured || status === 'loading' ? (
        <View style={{ flexDirection: layout.isDesktop ? 'row' : 'column', alignItems: 'stretch', gap: spacing[16] }}>
          <View style={{ flex: layout.isDesktop ? 1.55 : undefined, minWidth: 0 }}>
            {featured ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.navigate('CountryDetails', { countryCode: featured.cca3 })}
                style={{ height: layout.isDesktop ? 424 : layout.isTablet ? 370 : 330, borderRadius: radii[28], overflow: 'hidden', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
              >
                <DestinationImage country={featured} style={{ width: '100%', height: '100%' }} />
                <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(6,12,10,0.2)' }} />
                <View style={{ position: 'absolute', top: spacing[16], left: spacing[16], borderRadius: radii[8], paddingHorizontal: spacing[12], paddingVertical: spacing[8], backgroundColor: 'rgba(9,13,11,0.74)', flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                  <Feather name="star" size={13} color={colors.accent} />
                  <Text style={{ color: '#FFFFFF', fontFamily: typography.mono, fontWeight: '700', fontSize: 10, letterSpacing: 0.8 }}>DESTINATION OF THE DAY</Text>
                </View>
                <View style={{ position: 'absolute', left: spacing[20], right: spacing[20], bottom: spacing[20], gap: 7 }}>
                  <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 11, letterSpacing: 1.2 }}>{featured.region?.toUpperCase() ?? 'A WORLD TO DISCOVER'}  /  {featured.cca3}</Text>
                  <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: layout.isDesktop ? 50 : 40, fontWeight: '700' }}>{featured.name.common}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <Text numberOfLines={1} style={{ flex: 1, color: '#F4F5EE', fontSize: 14 }}>{featured.capital?.[0] ?? featured.name.official}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.accent, borderRadius: radii[14], paddingHorizontal: 16, paddingVertical: 12 }}>
                      <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Explore</Text>
                      <Feather name="arrow-up-right" size={16} color={colors.onAccent} />
                    </View>
                  </View>
                </View>
              </Pressable>
            ) : (
              <View accessibilityRole="progressbar" style={{ height: layout.isDesktop ? 424 : 300, borderRadius: radii[28], backgroundColor: colors.elevated, padding: spacing[20], justifyContent: 'flex-end', gap: spacing[12] }}>
                <SkeletonBlock width="25%" height={10} />
                <SkeletonBlock width="75%" height={32} />
                <SkeletonBlock width="50%" height={14} />
              </View>
            )}
          </View>
          {layout.isDesktop ? (
            <View style={{ flex: 0.8, justifyContent: 'space-between', gap: spacing[12] }}>
              <View style={{ gap: spacing[8] }}>
                <Text style={{ color: colors.muted, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>A GOOD PLACE TO BEGIN</Text>
                <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 23, fontWeight: '700' }}>Choose your next trail.</Text>
              </View>
              {quickActions.map((item, index) => (
                <Pressable key={item.title} accessibilityRole="button" onPress={item.action} style={{ flex: 1, minHeight: 78, borderRadius: radii[20], borderWidth: 1, borderColor: colors.border, backgroundColor: index === 2 ? colors.accentSoft : colors.surface, paddingHorizontal: spacing[16], flexDirection: 'row', alignItems: 'center', gap: spacing[12] }}>
                  <View style={{ width: 42, height: 42, borderRadius: radii[14], backgroundColor: index === 2 ? colors.accent : colors.elevated, alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name={item.icon as React.ComponentProps<typeof Feather>['name']} size={19} color={index === 2 ? colors.onAccent : colors.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 15, fontWeight: '700' }}>{item.title}</Text>
                    <Text style={{ color: colors.secondary, fontSize: 12, marginTop: 3 }}>{item.detail}</Text>
                  </View>
                  <Feather name="arrow-up-right" size={17} color={colors.secondary} />
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {!layout.isDesktop ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[12] }}>
          {quickActions.map((item, index) => (
            <Pressable key={item.title} accessibilityRole="button" onPress={item.action} style={{ flexBasis: layout.isTablet ? '23%' : '47%', flexGrow: 1, minHeight: 104, borderRadius: radii[20], borderWidth: 1, borderColor: colors.border, backgroundColor: index === 2 ? colors.accentSoft : colors.surface, padding: spacing[16], justifyContent: 'space-between' }}>
              <View style={{ width: 38, height: 38, borderRadius: radii[12], backgroundColor: index === 2 ? colors.accent : colors.elevated, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name={item.icon as React.ComponentProps<typeof Feather>['name']} size={18} color={index === 2 ? colors.onAccent : colors.accent} />
              </View>
              <View>
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>{item.title}</Text>
                <Text style={{ color: colors.secondary, fontSize: 11, marginTop: 2 }}>{item.detail}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
      {status === 'failed' && error ? (
        <View style={{ padding: spacing[16], borderRadius: 16, backgroundColor: colors.surface, gap: 12 }}>
          <Text style={{ color: colors.error }}>Could not refresh the country catalogue.</Text>
          <Pressable accessibilityRole="button" onPress={() => void dispatch(refreshCountries())}>
            <Text style={{ color: colors.accent, fontWeight: '700' }}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <ScreenIntro eyebrow="The world, one destination at a time" title="Discover countries" />
        </View>
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate('CountryExplorer')} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}>
          <Text style={{ color: colors.accent, fontWeight: '800' }}>See all  →</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: colors.secondary, fontSize: 11, fontFamily: typography.mono }}>
          {lastSyncedAt ? `SYNC ${lastSyncedAt.slice(11, 16)} UTC` : 'LOCAL CACHE'}
        </Text>
        <Text style={{ color: colors.secondary, fontFamily: typography.mono, fontSize: 10 }}>
          {refreshing ? 'UPDATING' : `${items.length} DESTINATIONS`}
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing[12] }}>
        {(popular.length ? popular : items.slice(0, 3)).map(country => (
          <CountryCard
            key={country.cca3}
            country={country}
            compact
            onPress={() => navigation.navigate('CountryDetails', { countryCode: country.cca3 })}
          />
        ))}
        {popular.length === 0 && items.length === 0 && status !== 'loading' ? (
          <View style={{ width: 240, minHeight: 180, borderRadius: radii[16], backgroundColor: colors.surface, padding: spacing[16], justifyContent: 'center', gap: spacing[8] }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>Your atlas is ready</Text>
            <Text style={{ color: colors.secondary }}>Connect to load country profiles for offline journeys.</Text>
            <Pressable accessibilityRole="button" disabled={refreshing} onPress={() => void dispatch(refreshCountries())}>
              <Text style={{ color: colors.accent, fontWeight: '800' }}>{refreshing ? 'Loading…' : 'Load destinations →'}</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </ScrollView>
  );
}

export function ExploreScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'CountryExplorer'>) {
  const dispatch = useAppDispatch();
  const searchUserId = useAppSelector(state => state.auth.user?.id);
  const { items, refreshing, status, error } = useAppSelector(state => state.countries);
  const { colors, spacing, typography, radii } = useTheme();
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('All');
  const [subregion, setSubregion] = useState('All');
  const [sortBy, setSortBy] = useState<'name' | 'population' | 'area'>('name');
  const [interestError, setInterestError] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const regions = ['All', 'Africa', 'Americas', 'Asia', 'Europe', 'Oceania'];
  const subregions = useMemo(() => [
    'All',
    ...Array.from(new Set(items
      .filter(country => region === 'All' || country.region === region)
      .map(country => country.subregion)
      .filter((value): value is string => Boolean(value)))).sort(),
  ], [items, region]);

  useEffect(() => {
    void dispatch(loadCachedCountries());
    if (items.length === 0) void dispatch(refreshCountries());
  }, [dispatch, items.length]);

  useEffect(() => {
    const searchQuery = query.trim();
    if (!searchUserId || searchQuery.length < 3) return;
    const timer = setTimeout(() => {
      void trackTravelInterest(searchUserId, 'COUNTRY_SEARCH', { searchQuery })
        .catch(error => setInterestError(error instanceof Error ? error.message : 'Search interest sync failed.'));
    }, 900);
    return () => clearTimeout(timer);
  }, [query, searchUserId]);

  const filtered = useMemo(() => items
    .filter(country =>
      (region === 'All' || country.region === region) &&
      (subregion === 'All' || country.subregion === subregion) &&
      [country.name.common, country.name.official, ...(country.capital ?? [])]
        .some(value => value.toLowerCase().includes(query.trim().toLowerCase())),
    )
    .sort((left, right) => {
      if (sortBy === 'population') return (right.population ?? 0) - (left.population ?? 0);
      if (sortBy === 'area') return (right.area ?? 0) - (left.area ?? 0);
      return left.name.common.localeCompare(right.name.common);
    }), [items, query, region, sortBy, subregion]);

  return (
    <View style={{ flex: 1, width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', backgroundColor: colors.background, paddingTop: layout.isDesktop ? 32 : 20 }}>
      <View style={{ paddingHorizontal: spacing[20], gap: spacing[12] }}>
        <BrandHeader compact showBack />
        <ScreenIntro eyebrow="Field atlas / discovery" title="Explore the world" description="Filter by region, follow your curiosity, and save places for the journey." />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>COUNTRY INDEX · {filtered.length} RESULTS</Text>
          <Pressable accessibilityRole="button" disabled={refreshing} onPress={() => void dispatch(refreshCountries())} style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border }}>
            <Text style={{ color: colors.accent, fontWeight: '700' }}>{refreshing ? 'Syncing…' : 'Refresh'}</Text>
          </Pressable>
        </View>
        <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing[12], borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing[16] }}>
          <Feather name="search" size={19} color={colors.accent} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search country or capital"
            placeholderTextColor={colors.secondary}
            accessibilityLabel="Search countries by name or capital"
            style={{ flex: 1, height: 54, color: colors.text, fontSize: 15 }}
          />
          {query ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear country search" onPress={() => setQuery('')} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
              <Feather name="x-circle" size={18} color={colors.secondary} />
            </Pressable>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {regions.map(value => (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={`Filter region: ${value}`}
              accessibilityState={{ selected: region === value }}
              onPress={() => {
              setRegion(value);
              setSubregion('All');
              if (value !== 'All' && searchUserId) void trackTravelInterest(searchUserId, 'ATLAS_REGION', { region: value })
                .catch(error => setInterestError(error instanceof Error ? error.message : 'Region interest sync failed.'));
              }}
              style={{ height: 40, borderRadius: radii.pill, borderWidth: 1, borderColor: region === value ? colors.accent : colors.border, backgroundColor: region === value ? colors.accent : colors.surface, paddingHorizontal: 16, justifyContent: 'center' }}
            >
              <Text style={{ color: region === value ? colors.onAccent : colors.text, fontWeight: '700' }}>{value}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {subregions.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityLabel="Filter by subregion">
            {subregions.map(value => (
              <Pressable key={value} accessibilityRole="button" accessibilityLabel={`Filter subregion: ${value}`} accessibilityState={{ selected: subregion === value }} onPress={() => setSubregion(value)} style={{ minHeight: 36, borderRadius: radii.pill, borderWidth: 1, borderColor: subregion === value ? colors.accent : colors.border, backgroundColor: subregion === value ? colors.accentSoft : colors.surface, paddingHorizontal: 12, justifyContent: 'center' }}>
                <Text style={{ color: subregion === value ? colors.accent : colors.text, fontSize: 12, fontWeight: '700' }}>{value}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: colors.secondary, fontSize: 12 }}>Sort:</Text>
          {(['name', 'population', 'area'] as const).map(value => (
            <Pressable key={value} accessibilityRole="button" onPress={() => setSortBy(value)} style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: sortBy === value ? colors.accent : colors.surface, borderWidth: 1, borderColor: sortBy === value ? colors.accent : colors.border }}>
              <Text style={{ color: sortBy === value ? colors.onAccent : colors.text, fontSize: 12, textTransform: 'capitalize' }}>{value}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {status === 'failed' && error ? (
        <View style={{ margin: spacing[20], padding: spacing[16], borderRadius: radii[12], backgroundColor: colors.surface }}>
          <Text style={{ color: colors.error }}>{error}</Text>
          <Pressable onPress={() => void dispatch(refreshCountries())} style={{ marginTop: 8 }}><Text style={{ color: colors.accent }}>Retry</Text></Pressable>
        </View>
      ) : null}
      {interestError ? <Text accessibilityRole="alert" style={{ color: colors.offline, paddingHorizontal: spacing[20] }}>{interestError}</Text> : null}
      {status === 'loading' ? (
        <View style={{ padding: spacing[20], gap: spacing[12] }}>
          {[0, 1, 2].map(value => <View key={value} style={{ height: 130, borderRadius: radii[16], backgroundColor: colors.elevated }} />)}
        </View>
      ) : filtered.length === 0 && status !== 'idle' ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing[24] }}>
          <View style={{ width: '100%', maxWidth: 460, alignItems: 'center', padding: spacing[32], borderRadius: radii[24], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
            <View style={{ width: 60, height: 60, borderRadius: radii[20], backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Feather name="map" size={25} color={colors.accent} />
            </View>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 22, fontWeight: '700', marginTop: spacing[16] }}>No trail by that name.</Text>
            <Text style={{ color: colors.secondary, textAlign: 'center', marginTop: spacing[8], lineHeight: 21 }}>Try another country or capital, or widen your region filters.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => { setQuery(''); setRegion('All'); setSubregion('All'); }}
              style={{ minHeight: 48, justifyContent: 'center', marginTop: spacing[16], paddingHorizontal: spacing[16], borderRadius: radii[14], backgroundColor: colors.accent }}
            >
              <Text style={{ color: colors.onAccent, fontWeight: '700' }}>Reset the atlas</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <FlatList
          data={filtered}
          key={layout.columns}
          numColumns={layout.columns}
          keyExtractor={item => item.cca3}
          contentContainerStyle={{ padding: spacing[20], gap: spacing[12] }}
          columnWrapperStyle={{ gap: spacing[12] }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void dispatch(refreshCountries())} />}
          renderItem={({ item }) => (
            <View style={{ flex: 1, maxWidth: width < 768 ? (width - spacing[20] * 2 - spacing[12]) / 2 : undefined }}>
              <CountryCard country={item} onPress={() => navigation.navigate('CountryDetails', { countryCode: item.cca3 })} />
            </View>
          )}
        />
      )}
    </View>
  );
}
