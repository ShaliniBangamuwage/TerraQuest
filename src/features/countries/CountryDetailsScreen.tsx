import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { fetchCountryByCode } from '../../services/api/restCountries';
import { authenticatedJson } from '../../services/api/backendApi';
import { trackTravelInterest } from '../../services/api/reels';
import type { RestCountry } from '../../services/api/restCountries';
import { toggleFavourite } from '../favourites/favouritesSlice';
import { loadCollections, toggleCollectionCountry } from '../collections/collectionsSlice';
import { useTheme } from '../../theme/ThemeProvider';
import { DestinationImage } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import { useTerraMindAssistant } from '../terraMind/TerraMindAssistantContext';

export function CountryDetailsScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'CountryDetails'>) {
  const code = route.params.countryCode;
  const dispatch = useAppDispatch();
  const cached = useAppSelector(state => state.countries.items);
  const userId = useAppSelector(state => state.auth.user?.id);
  const favourites = useAppSelector(state => state.favourites.items);
  const collections = useAppSelector(state => state.collections.items);
  const [country, setCountry] = useState<RestCountry | null>(cached.find(item => item.cca3 === code) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [detailRetry, setDetailRetry] = useState(0);
  const [weather, setWeather] = useState<{ countryCode: string; temperature: number; feelsLike: number; humidity: number; timezone: string | null } | null>(null);
  const [weatherError, setWeatherError] = useState<{ countryCode: string; message: string } | null>(null);
  const [weatherReload, setWeatherReload] = useState(0);
  const [amount, setAmount] = useState('1');
  const [exchangeRate, setExchangeRate] = useState<{ currencyCode: string; rate: number } | null>(null);
  const [exchangeError, setExchangeError] = useState<{ currencyCode: string; message: string } | null>(null);
  const [exchangeReload, setExchangeReload] = useState(0);
  const [localTime, setLocalTime] = useState(new Date());
  const trackedCountryRef = useRef<string | null>(null);
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const insets = useSafeAreaInsets();
  const { openAssistant } = useTerraMindAssistant();
  const isFavourite = favourites.some(item => item.cca3 === code);

  useEffect(() => {
    void dispatch(loadCollections());
  }, [dispatch]);

  useEffect(() => {
    if (!userId || !country || country.cca3 !== code) return;
    const trackingKey = `${userId}:${country.cca3}`;
    if (trackedCountryRef.current === trackingKey) return;
    trackedCountryRef.current = trackingKey;
    void trackTravelInterest(userId, 'COUNTRY_DETAIL', {
      countryCode: country.cca3,
      countryName: country.name.common,
      ...(country.region ? { region: country.region } : {}),
    }).catch(cause => {
      setError(cause instanceof Error ? `Travel interest sync failed: ${cause.message}` : 'Travel interest sync failed.');
    });
  }, [code, country, userId]);

  useEffect(() => {
    let active = true;
    fetchCountryByCode(code)
      .then(result => { if (active) setCountry(result[0] ?? null); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Unable to load country'); });
    return () => { active = false; };
  }, [code, detailRetry]);

  useEffect(() => {
    const timer = setInterval(() => setLocalTime(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const coordinates = country?.latlng;
    if (!country || country.cca3 !== code || !coordinates || coordinates.length < 2) return;
    let active = true;
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${coordinates[0]}&longitude=${coordinates[1]}&current=temperature_2m,relative_humidity_2m,apparent_temperature&timezone=auto`)
      .then(async response => {
        if (!response.ok) throw new Error(`Weather service returned ${response.status}`);
        return response.json() as Promise<{ timezone?: string; current?: { temperature_2m: number; apparent_temperature: number; relative_humidity_2m: number } }>;
      })
      .then(data => {
        if (!data.current) throw new Error('Current weather data is unavailable');
        if (active) setWeather({
          countryCode: code,
          temperature: data.current.temperature_2m,
          feelsLike: data.current.apparent_temperature,
          humidity: data.current.relative_humidity_2m,
          timezone: data.timezone ?? null,
        });
      })
      .catch(cause => {
        if (active) setWeatherError({
          countryCode: code,
          message: cause instanceof Error ? cause.message : 'Weather is unavailable',
        });
      });
    return () => { active = false; };
  }, [code, country, weatherReload]);

  const currencyCode = Object.keys(country?.currencies ?? {})[0];
  useEffect(() => {
    if (!currencyCode || currencyCode === 'USD') return;
    const requestCurrencyCode = currencyCode;
    let active = true;
    authenticatedJson<{ rates?: Record<string, number> }>(
      `/ai/currency?amount=1&from=${encodeURIComponent(requestCurrencyCode)}&to=USD`,
    )
      .then(data => {
        if (active && typeof data.rates?.USD === 'number') setExchangeRate({ currencyCode: requestCurrencyCode, rate: data.rates.USD });
        else if (active) setExchangeError({ currencyCode: requestCurrencyCode, message: 'No USD exchange rate is available for this currency.' });
      })
      .catch(cause => {
        if (active) setExchangeError({
          currencyCode: requestCurrencyCode,
          message: cause instanceof Error ? cause.message : 'Exchange rate is unavailable',
        });
      });
    return () => { active = false; };
  }, [currencyCode, exchangeReload]);

  const related = useMemo(() => {
    if (!country) return [];
    return cached.filter(item => item.region === country.region && item.cca3 !== country.cca3).slice(0, 6);
  }, [cached, country]);

  async function shareCountry() {
    if (!country) return;
    const message = `Discover ${country.name.common} with TerraQuest`;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: country.name.common, text: message });
      } else {
        await Share.share({ title: country.name.common, message });
      }
    } catch {
      await Linking.openURL(`mailto:?subject=${encodeURIComponent(country.name.common)}&body=${encodeURIComponent(message)}`);
    }
  }

  if (!country) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: spacing[24] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 22 }}>{error ? 'Country unavailable' : 'Loading country…'}</Text>
        {error ? <Text style={{ color: colors.error, marginTop: 8, textAlign: 'center' }}>{error}</Text> : null}
        {error ? (
          <Pressable accessibilityRole="button" onPress={() => setDetailRetry(value => value + 1)} style={{ minHeight: 48, justifyContent: 'center', marginTop: spacing[12], paddingHorizontal: spacing[20], borderRadius: radii.pill, backgroundColor: colors.accent }}>
            <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Retry country profile</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const languageList = Object.values(country.languages ?? {}).join(', ') || 'Not available';
  const currencyList = Object.values(country.currencies ?? {}).map(value => `${value.name}${value.symbol ? ` (${value.symbol})` : ''}`).join(', ') || 'Not available';
  const firstTimezone = country.timezones?.[0] ?? 'UTC';
  const offsetMatch = firstTimezone.match(/^UTC([+-])(\d{2}):?(\d{2})?$/);
  const offsetMinutes = offsetMatch
    ? (offsetMatch[1] === '-' ? -1 : 1) * (Number(offsetMatch[2]) * 60 + Number(offsetMatch[3] ?? 0))
    : 0;
  const weatherForCountry = weather?.countryCode === code ? weather : null;
  const ianaTimezone = weatherForCountry?.timezone ?? null;
  let countryTime: string;
  try {
    countryTime = ianaTimezone
      ? localTime.toLocaleTimeString([], { timeZone: ianaTimezone, hour: '2-digit', minute: '2-digit' })
      : new Date(localTime.getTime() + offsetMinutes * 60_000).toLocaleTimeString([], { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' });
  } catch {
    countryTime = new Date(localTime.getTime() + offsetMinutes * 60_000).toLocaleTimeString([], { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' });
  }
  const weatherErrorForCountry = weatherError?.countryCode === code ? weatherError.message : null;
  const weatherPending = !!country.latlng && !weatherForCountry && !weatherErrorForCountry;
  const currentExchangeRate = currencyCode === 'USD'
    ? 1
    : exchangeRate && exchangeRate.currencyCode === currencyCode ? exchangeRate.rate : null;
  const currentExchangeError = exchangeError && exchangeError.currencyCode === currencyCode ? exchangeError.message : null;
  const dataRows = [
    ['Capital', country.capital?.join(', ') ?? 'Not available'],
    ['Region', country.subregion ? `${country.region ?? 'Unknown'} / ${country.subregion}` : country.region ?? 'Not available'],
    ['Population', country.population?.toLocaleString() ?? 'Not available'],
    ['Area', country.area ? `${country.area.toLocaleString()} km²` : 'Not available'],
    ['Languages', languageList],
    ['Currencies', currencyList],
    ['Time zones', country.timezones?.join(', ') ?? 'Not available'],
    ['Coordinates', country.latlng?.length === 2 ? `${country.latlng[0].toFixed(4)}°, ${country.latlng[1].toFixed(4)}°` : 'Not available'],
    ['Calling codes', country.idd?.root
      ? `${country.idd.root}${country.idd.suffixes?.length === 1 ? country.idd.suffixes[0] : ''}`
      : 'Not available'],
    ['Borders', country.borders?.join(', ') ?? 'No bordering countries'],
  ];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: 40, alignItems: 'center' }}>
      <View style={{ width: '100%', maxWidth: layout.contentMaxWidth, height: layout.isDesktop ? 500 : 360, backgroundColor: colors.elevated }}>
        <DestinationImage country={country} style={{ position: 'absolute', width: '100%', height: '100%' }} />
        <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(7,12,10,0.38)' }} />
        <View style={{ paddingTop: insets.top + spacing[8], paddingHorizontal: spacing[16], flexDirection: 'row', justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Main')} style={{ width: 46, height: 46, borderRadius: radii.pill, backgroundColor: 'rgba(8,12,10,0.78)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)', alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="arrow-left" size={20} color="#FFFFFF" />
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Ask TerraMind about ${country.name.common}`} onPress={() => openAssistant(`Country detail: ${country.name.common}, ${country.region ?? 'region not listed'}.`)} style={{ width: 46, height: 46, borderRadius: radii.pill, backgroundColor: 'rgba(8,12,10,0.78)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)', alignItems: 'center', justifyContent: 'center' }}>
              <Feather name="zap" size={19} color={colors.accent} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={isFavourite ? 'Remove from favourites' : 'Add to favourites'} onPress={() => void dispatch(toggleFavourite(country))} style={{ width: 46, height: 46, borderRadius: radii.pill, backgroundColor: 'rgba(8,12,10,0.78)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)', alignItems: 'center', justifyContent: 'center' }}>
              <Feather name="heart" size={20} color={isFavourite ? colors.accent : '#FFFFFF'} />
            </Pressable>
          </View>
        </View>
        <View style={{ position: 'absolute', left: spacing[20], right: spacing[20], bottom: spacing[20], gap: 5 }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 11, letterSpacing: 1 }}>{country.cca3}  ·  FIELD REPORT</Text>
          <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: layout.isDesktop ? 56 : 42, fontWeight: '700' }}>{country.name.common}</Text>
          <Text style={{ color: '#E8ECE4' }}>{country.region ?? 'Explore this destination'}  ·  {country.name.official}</Text>
        </View>
      </View>
      <View style={{ width: '100%', maxWidth: layout.contentMaxWidth, padding: layout.gutter, gap: spacing[20] }}>
        {country.flags?.png ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[12] }}>
            <Image
              accessibilityLabel={country.flags.alt ?? `Flag of ${country.name.common}`}
              source={{ uri: country.flags.png }}
              resizeMode="cover"
              style={{ width: 52, height: 36, borderRadius: radii[8], borderWidth: 1, borderColor: colors.border }}
            />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 0.8 }}>
                NATIONAL FLAG  ·  {country.cca3}
              </Text>
              <Text style={{ color: colors.secondary, fontSize: 13 }}>{country.name.official}</Text>
            </View>
          </View>
        ) : null}
        {error ? (
          <View accessibilityRole="alert" style={{ borderRadius: radii[12], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.offline, padding: spacing[12], gap: 6 }}>
            <Text style={{ color: colors.offline }}>Showing the cached country profile. Live refresh failed: {error}</Text>
            <Pressable accessibilityRole="button" onPress={() => setDetailRetry(value => value + 1)}>
              <Text style={{ color: colors.accent, fontWeight: '700' }}>Retry live details</Text>
            </Pressable>
          </View>
        ) : null}
        <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>THE ESSENTIALS</Text>
        <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[12] }}>
          {dataRows.map(([label, value]) => (
            <View key={label} style={{ flexDirection: 'row', gap: 12 }}>
              <Text style={{ width: 96, color: colors.secondary, fontSize: 13 }}>{label}</Text>
              <Text style={{ flex: 1, color: colors.text, fontSize: 14 }}>{value}</Text>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: spacing[12] }}>
          {(country.maps?.openStreetMaps ?? country.maps?.googleMaps) ? (
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL((country.maps?.openStreetMaps ?? country.maps?.googleMaps)!)} style={{ flex: 1, height: 48, borderRadius: radii.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
              <Feather name="map" size={18} color={colors.onAccent} />
              <Text style={{ color: colors.onAccent, fontWeight: '700' }}>Open map</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => void shareCountry()} style={{ flex: 1, height: 48, borderRadius: radii.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
            <Feather name="share-2" size={18} color={colors.text} />
            <Text style={{ color: colors.text, fontWeight: '700' }}>Share</Text>
          </Pressable>
        </View>
        <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 6 }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10 }}>LOCAL FIELD TIME · {ianaTimezone ?? firstTimezone}</Text>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 28 }}>{countryTime}</Text>
          <Text style={{ color: colors.secondary, fontSize: 12 }}>
            {ianaTimezone ? "DST-aware time from the destination's IANA timezone." : 'Estimated until live timezone data is available.'}
          </Text>
        </View>
        <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[8] }}>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>Weather now</Text>
          {weatherPending ? <ActivityIndicator color={colors.accent} /> : weatherForCountry ? (
            <Text style={{ color: colors.secondary }}>
              {weatherForCountry.temperature}°C · feels like {weatherForCountry.feelsLike}°C · humidity {weatherForCountry.humidity}%
            </Text>
          ) : (
            <View style={{ gap: 6 }}>
              <Text style={{ color: weatherErrorForCountry ? colors.offline : colors.secondary }}>
                {weatherErrorForCountry ?? 'Weather coordinates are not available for this destination.'}
              </Text>
              {weatherErrorForCountry ? <Pressable accessibilityRole="button" onPress={() => setWeatherReload(value => value + 1)}><Text style={{ color: colors.accent }}>Retry weather</Text></Pressable> : null}
            </View>
          )}
          {weatherForCountry ? (
            <Text style={{ color: colors.secondary, fontSize: 11 }}>Live conditions · Open-Meteo</Text>
          ) : null}
        </View>
        <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[8] }}>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>Currency snapshot</Text>
          <Text style={{ color: colors.secondary, fontSize: 12 }}>
            {currencyCode ? `${currencyCode} to USD · rates may be unavailable offline` : 'Currency data is not available.'}
          </Text>
          {currencyCode ? (
            <TextInput
              value={amount}
              onChangeText={value => setAmount(value.replace(/[^\d.]/g, ''))}
              keyboardType="decimal-pad"
              accessibilityLabel={`Amount in ${currencyCode}`}
              placeholder="Amount"
              placeholderTextColor={colors.secondary}
              style={{ height: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.text, paddingHorizontal: spacing[12] }}
            />
          ) : null}
          {currentExchangeRate !== null && Number.isFinite(Number(amount)) ? (
            <Text style={{ color: colors.accent, fontWeight: '700' }}>
              {amount || '0'} {currencyCode} ≈ {(Number(amount || 0) * currentExchangeRate).toFixed(2)} USD
            </Text>
          ) : null}
          {currencyCode && currentExchangeRate === null && !currentExchangeError ? <ActivityIndicator color={colors.accent} /> : null}
          {currentExchangeError ? <Text style={{ color: colors.offline, fontSize: 12 }}>{currentExchangeError}</Text> : null}
          {currentExchangeError ? <Pressable accessibilityRole="button" onPress={() => setExchangeReload(value => value + 1)}><Text style={{ color: colors.accent }}>Retry exchange rate</Text></Pressable> : null}
        </View>
        {collections.length > 0 ? (
          <View style={{ gap: spacing[8] }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18 }}>Save to collection</Text>
            {collections.map(collection => {
              const saved = collection.countryCodes.includes(country.cca3);
              return (
                <Pressable
                  key={collection.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: saved }}
                  onPress={() => void dispatch(toggleCollectionCountry({ collectionId: collection.id, countryCode: country.cca3 }))}
                  style={{ minHeight: 48, borderRadius: radii[12], backgroundColor: colors.surface, borderWidth: 1, borderColor: saved ? colors.accent : colors.border, paddingHorizontal: spacing[16], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                >
                  <Text style={{ color: colors.text, fontWeight: '600' }}>{collection.name}</Text>
                  <Text style={{ color: saved ? colors.accent : colors.secondary }}>{saved ? 'Saved' : 'Add'}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {related.length > 0 ? (
          <View style={{ gap: spacing[12] }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 22 }}>Related destinations</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing[12] }}>
              {related.map(item => (
                <Pressable key={item.cca3} onPress={() => navigation.push('CountryDetails', { countryCode: item.cca3 })} style={{ width: 180, height: 132, borderRadius: radii[12], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', justifyContent: 'flex-end' }}>
                  <DestinationImage country={item} style={{ position: 'absolute', width: '100%', height: '100%' }} />
                  <View style={{ padding: spacing[12], backgroundColor: 'rgba(7,12,10,0.74)' }}>
                    <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontWeight: '700' }}>{item.name.common}</Text>
                    <Text style={{ color: '#D5DED2', fontSize: 11 }}>{item.region}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}
