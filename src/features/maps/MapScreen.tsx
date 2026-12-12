import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Feather } from '@expo/vector-icons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppTabParamList, RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { trackTravelInterest } from '../../services/api/reels';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';

type Props = CompositeScreenProps<
  BottomTabScreenProps<AppTabParamList, 'Atlas'>,
  NativeStackScreenProps<RootStackParamList>
>;

const regions = ['All', 'Africa', 'Americas', 'Asia', 'Europe', 'Oceania'] as const;

export function MapScreen({ navigation }: Props) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const items = useAppSelector(state => state.countries.items);
  const userId = useAppSelector(state => state.auth.user?.id);
  const [selectedRegion, setSelectedRegion] = useState<(typeof regions)[number]>('All');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'population'>('name');
  const [interestError, setInterestError] = useState<string | null>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [mapZoom, setMapZoom] = useState(1);
  const [mapOffset, setMapOffset] = useState({ x: 0, y: 0 });
  const [pinchStartZoom, setPinchStartZoom] = useState(1);

  const filteredCountries = useMemo(() => items
    .filter(country =>
      (selectedRegion === 'All' || country.region === selectedRegion) &&
      [country.name.common, country.name.official, ...(country.capital ?? [])]
        .some(value => value.toLowerCase().includes(query.trim().toLowerCase())),
    )
    .slice()
    .sort((left, right) => sortBy === 'population'
      ? (right.population ?? 0) - (left.population ?? 0)
      : left.name.common.localeCompare(right.name.common)),
  [items, query, selectedRegion, sortBy]);

  const regionCounts = useMemo(() => Object.fromEntries(
    regions.filter(region => region !== 'All').map(region => [
      region,
      items.filter(country => country.region === region).length,
    ]),
  ) as Record<Exclude<(typeof regions)[number], 'All'>, number>, [items]);

  function chooseRegion(region: (typeof regions)[number]) {
    setSelectedRegion(region);
    if (userId && region !== 'All') {
      void trackTravelInterest(userId, 'ATLAS_REGION', { region })
        .catch(error => setInterestError(error instanceof Error ? error.message : 'Atlas preference sync failed.'));
    }
  }

  const mapGesture = useMemo(() => {
    const pan = Gesture.Pan()
      .onUpdate(event => {
        if (mapZoom <= 1) return;
        const limit = 48 * mapZoom;
        setMapOffset({
          x: Math.max(-limit, Math.min(limit, event.translationX)),
          y: Math.max(-limit, Math.min(limit, event.translationY)),
        });
      });
    const pinch = Gesture.Pinch()
      .onBegin(() => {
        setPinchStartZoom(mapZoom);
      })
      .onUpdate(event => {
        setMapZoom(Math.max(1, Math.min(4, pinchStartZoom * event.scale)));
      });
    return Gesture.Simultaneous(pan, pinch);
  }, [mapZoom, pinchStartZoom]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[20], paddingBottom: 128 }}
    >
      <BrandHeader compact />
      <ScreenIntro
        eyebrow="World explorer"
        title="Atlas"
        description="Browse by region or search the full destination catalogue."
      />

      <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing[12], borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing[16] }}>
        <Feather name="search" size={19} color={colors.accent} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search countries or capitals"
          placeholderTextColor={colors.secondary}
          accessibilityLabel="Search Atlas countries"
          style={{ flex: 1, height: 54, color: colors.text, fontSize: 15 }}
        />
        {query.length > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear Atlas search" onPress={() => setQuery('')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="x" size={18} color={colors.secondary} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {regions.map(region => {
          const selected = selectedRegion === region;
          const count = region === 'All' ? items.length : regionCounts[region];
          return (
            <Pressable
              key={region}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => chooseRegion(region)}
              style={{ minHeight: 44, borderRadius: radii.pill, borderWidth: 1, borderColor: selected ? colors.accent : colors.border, backgroundColor: selected ? colors.accent : colors.surface, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <Text style={{ color: selected ? colors.onAccent : colors.text, fontWeight: '700', fontSize: 12 }}>{region}</Text>
              <Text style={{ color: selected ? colors.onAccent : colors.secondary, fontFamily: typography.mono, fontSize: 10 }}>{count}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <GestureDetector gesture={mapGesture}>
      <View
        accessibilityLabel="Interactive coordinate map. Drag to pan and pinch to zoom."
        style={{ height: layout.isDesktop ? 390 : layout.isTablet ? 330 : 280, borderRadius: radii[24], overflow: 'hidden', backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border }}
      >
        <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, transform: [{ translateX: mapOffset.x }, { translateY: mapOffset.y }, { scale: mapZoom }] }}>
          {[1, 2, 3, 4].map(line => (
            <View key={`lat-${line}`} style={{ position: 'absolute', top: `${line * 20}%`, left: 0, right: 0, height: 1, backgroundColor: colors.border, opacity: 0.72 }} />
          ))}
          {[1, 2, 3, 4, 5].map(line => (
            <View key={`lon-${line}`} style={{ position: 'absolute', left: `${line * 16.66}%`, top: 0, bottom: 0, width: 1, backgroundColor: colors.border, opacity: 0.72 }} />
          ))}
          {[
            { left: '12%', top: '34%', width: '18%', height: '23%' },
            { left: '25%', top: '58%', width: '11%', height: '19%' },
            { left: '43%', top: '27%', width: '10%', height: '19%' },
            { left: '50%', top: '43%', width: '18%', height: '30%' },
            { left: '68%', top: '31%', width: '18%', height: '27%' },
            { left: '82%', top: '63%', width: '10%', height: '12%' },
          ].map((shape, index) => (
            <View
              key={`continent-${index}`}
              style={{ position: 'absolute', left: shape.left, top: shape.top, width: shape.width, height: shape.height, borderRadius: 999, backgroundColor: colors.accent, opacity: 0.09 }}
            />
          ))}
          {filteredCountries.filter(country => country.latlng?.length === 2).slice(0, 180).map(country => {
            const [latitude, longitude] = country.latlng ?? [0, 0];
            const left = ((longitude + 180) / 360) * 100;
            const top = ((90 - latitude) / 180) * 100;
            const selected = selectedCode === country.cca3;
            return (
              <Pressable
                key={country.cca3}
                accessibilityRole="button"
                accessibilityLabel={`Map location: ${country.name.common}`}
                onPress={() => setSelectedCode(country.cca3)}
                style={{
                  position: 'absolute',
                  left: `${Math.max(2, Math.min(98, left))}%`,
                  top: `${Math.max(8, Math.min(92, top))}%`,
                  width: selected ? 30 : 24,
                  height: selected ? 30 : 24,
                  marginLeft: selected ? -15 : -12,
                  marginTop: selected ? -15 : -12,
                  borderRadius: radii.pill,
                  backgroundColor: selected ? colors.accent : `${colors.accent}99`,
                  borderWidth: selected ? 2 : 1,
                  borderColor: colors.background,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {selected ? <View style={{ width: 6, height: 6, borderRadius: radii.pill, backgroundColor: colors.onAccent }} /> : null}
              </Pressable>
            );
          })}
        </View>

        <View style={{ position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between', pointerEvents: 'none' }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 9, letterSpacing: 0.8 }}>OFFLINE COORDINATE ATLAS</Text>
          <Text style={{ color: colors.secondary, fontFamily: typography.mono, fontSize: 9 }}>{Math.round(mapZoom * 100)}%</Text>
        </View>

        <View style={{ position: 'absolute', top: 42, right: 10, gap: 6 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" onPress={() => setMapZoom(value => Math.min(4, value * 1.25))} style={{ width: 44, height: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="plus" size={18} color={colors.text} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" onPress={() => setMapZoom(value => { if (value <= 1) setMapOffset({ x: 0, y: 0 }); return Math.max(1, value / 1.25); })} style={{ width: 44, height: 44, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="minus" size={18} color={colors.text} />
          </Pressable>
        </View>

        {selectedCode ? (() => {
          const selectedCountry = items.find(country => country.cca3 === selectedCode);
          if (!selectedCountry) return null;
          return (
            <View style={{ position: 'absolute', left: 10, right: 64, bottom: 10, minHeight: 58, borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, backgroundColor: 'rgba(9,13,11,0.88)', paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: 14, fontWeight: '800' }}>{selectedCountry.name.common}</Text>
                <Text numberOfLines={1} style={{ color: '#C4CEC6', fontSize: 10 }}>{selectedCountry.latlng?.join('°, ') ? `${selectedCountry.latlng?.[0]}°, ${selectedCountry.latlng?.[1]}°` : 'Coordinates unavailable'}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Open ${selectedCountry.name.common}`} onPress={() => navigation.navigate('CountryDetails', { countryCode: selectedCountry.cca3 })} style={{ width: 44, height: 44, borderRadius: radii.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="arrow-up-right" size={18} color={colors.onAccent} />
              </Pressable>
            </View>
          );
        })() : (
          <View style={{ position: 'absolute', left: 10, bottom: 10, borderRadius: radii[12], backgroundColor: 'rgba(9,13,11,0.78)', paddingHorizontal: 10, paddingVertical: 8 }}>
            <Text style={{ color: '#F5F3EB', fontSize: 10 }}>Tap a point · pinch to zoom · drag to pan</Text>
          </View>
        )}
      </View>
      </GestureDetector>

      <View style={{ gap: spacing[12] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[12] }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 21, fontWeight: '800' }}>
              {selectedRegion === 'All' ? 'All destinations' : selectedRegion}
            </Text>
            <Text style={{ color: colors.secondary, fontFamily: typography.mono, fontSize: 9, marginTop: 4 }}>
              {filteredCountries.length} {filteredCountries.length === 1 ? 'COUNTRY' : 'COUNTRIES'} · LOCAL & LIVE CATALOGUE
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {([
              ['name', 'A–Z'],
              ['population', 'Population'],
            ] as const).map(([value, label]) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: sortBy === value }}
                onPress={() => setSortBy(value)}
                style={{ minHeight: 44, borderRadius: radii.pill, borderWidth: 1, borderColor: sortBy === value ? colors.accent : colors.border, backgroundColor: sortBy === value ? colors.accentSoft : colors.surface, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: sortBy === value ? colors.accent : colors.secondary, fontWeight: '700', fontSize: 10 }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {interestError ? (
          <Text accessibilityRole="alert" style={{ color: colors.offline }}>{interestError}</Text>
        ) : null}

        <View style={{ gap: 8 }}>
          {filteredCountries.map(country => (
            <Pressable
              key={country.cca3}
              accessibilityRole="button"
              accessibilityLabel={`Open ${country.name.common} country profile`}
              onPress={() => navigation.navigate('CountryDetails', { countryCode: country.cca3 })}
              style={{
                minHeight: 72,
                borderRadius: radii[16],
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: selectedCode === country.cca3 ? colors.accent : colors.border,
                paddingHorizontal: spacing[12],
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing[12],
              }}
            >
              {country.flags?.png ? (
                <Image source={{ uri: country.flags.png }} resizeMode="cover" style={{ width: 48, height: 32, borderRadius: 6, borderWidth: 1, borderColor: colors.border }} />
              ) : (
                <View style={{ width: 48, height: 32, borderRadius: 6, backgroundColor: colors.elevated, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.secondary, fontFamily: typography.mono, fontSize: 9 }}>{country.cca3}</Text>
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: colors.text, fontFamily: typography.heading, fontSize: 16, fontWeight: '800' }}>
                  {country.name.common}
                </Text>
                <Text numberOfLines={1} style={{ color: colors.secondary, fontSize: 11, marginTop: 3 }}>
                  {country.capital?.[0] ?? country.subregion ?? country.region ?? country.cca3} · {country.region ?? 'Region unavailable'}
                </Text>
              </View>
              <View style={{ width: 38, height: 38, borderRadius: radii.pill, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="chevron-right" size={18} color={colors.accent} />
              </View>
            </Pressable>
          ))}
        </View>

        {query.length > 0 && filteredCountries.length === 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setQuery('')} style={{ minHeight: 48, borderRadius: radii.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Clear search</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}
