import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppTabParamList, RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { trackTravelInterest } from '../../services/api/reels';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, DestinationImage, ScreenIntro } from '../../shared/components/ExpeditionUI';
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

  const regionCountry = filteredCountries[0] ?? items[0];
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

      {regionCountry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open featured ${regionCountry.name.common} country`}
          onPress={() => navigation.navigate('CountryDetails', { countryCode: regionCountry.cca3 })}
          style={{ height: layout.isTablet ? 300 : 220, borderRadius: radii[24], overflow: 'hidden', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}
        >
          <DestinationImage country={regionCountry} style={{ position: 'absolute', width: '100%', height: '100%' }} />
          <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(7,12,10,0.38)' }} />
          <View style={{ position: 'absolute', left: spacing[16], right: spacing[16], bottom: spacing[16], gap: 6 }}>
            <View style={{ alignSelf: 'flex-start', borderRadius: radii.pill, backgroundColor: 'rgba(9,13,11,0.72)', paddingHorizontal: 10, paddingVertical: 7 }}>
              <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 9, letterSpacing: 0.8 }}>
                {selectedRegion === 'All' ? 'FEATURED DESTINATION' : selectedRegion.toUpperCase()}
              </Text>
            </View>
            <Text numberOfLines={2} style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: layout.isTablet ? 36 : 30, lineHeight: layout.isTablet ? 42 : 36, fontWeight: '800' }}>
              {regionCountry.name.common}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <Text numberOfLines={1} style={{ flex: 1, color: '#F5F3EB', fontSize: 13 }}>
                {regionCountry.capital?.[0] ?? regionCountry.subregion ?? regionCountry.region ?? 'Explore destination'}
              </Text>
              <View style={{ minHeight: 44, borderRadius: radii.pill, backgroundColor: colors.accent, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <Text style={{ color: colors.onAccent, fontWeight: '800', fontSize: 12 }}>Explore</Text>
                <Feather name="arrow-up-right" size={15} color={colors.onAccent} />
              </View>
            </View>
          </View>
        </Pressable>
      ) : (
        <View style={{ height: 220, borderRadius: radii[24], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', padding: spacing[20] }}>
          <Feather name="globe" size={34} color={colors.accent} />
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18, marginTop: 12 }}>No destinations to show</Text>
          <Text style={{ color: colors.secondary, textAlign: 'center', marginTop: 6 }}>Connect to refresh the catalogue or clear the search.</Text>
        </View>
      )}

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

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[12] }}>
          {filteredCountries.map(country => (
            <Pressable
              key={country.cca3}
              accessibilityRole="button"
              accessibilityLabel={`Open ${country.name.common} country profile`}
              onPress={() => navigation.navigate('CountryDetails', { countryCode: country.cca3 })}
              style={{
                width: layout.isDesktop ? '23%' : layout.isTablet ? '31.5%' : '100%',
                minHeight: layout.isTablet ? 220 : 176,
                borderRadius: radii[20],
                overflow: 'hidden',
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <DestinationImage country={country} style={{ width: '100%', height: layout.isTablet ? 144 : 118 }} />
              <View style={{ flex: 1, minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[8], paddingHorizontal: spacing[12], paddingVertical: spacing[8] }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontFamily: typography.heading, fontSize: 16, fontWeight: '800' }}>
                    {country.name.common}
                  </Text>
                  <Text numberOfLines={1} style={{ color: colors.secondary, fontSize: 11, marginTop: 3 }}>
                    {country.capital?.[0] ?? country.subregion ?? country.region ?? country.cca3}
                  </Text>
                </View>
                <View style={{ width: 38, height: 38, borderRadius: radii.pill, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Feather name="chevron-right" size={18} color={colors.accent} />
                </View>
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
