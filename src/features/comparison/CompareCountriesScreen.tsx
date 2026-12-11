import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { useTheme } from '../../theme/ThemeProvider';
import type { RestCountry } from '../../services/api/restCountries';
import { BrandHeader, DestinationImage, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = NativeStackScreenProps<RootStackParamList, 'CompareCountries'>;

export function CompareCountriesScreen(_props: Props) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const layout = getLayout(width);
  const countries = useAppSelector(state => state.countries.items);
  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
  const [selected, setSelected] = useState<[string | null, string | null]>([
    countries[0]?.cca3 ?? null,
    countries[1]?.cca3 ?? null,
  ]);
  const [selectorVisible, setSelectorVisible] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const selectedCodes: [string | null, string | null] = [
    selected[0] ?? countries[0]?.cca3 ?? null,
    selected[1] ?? countries[1]?.cca3 ?? null,
  ];
  const pair: [RestCountry | null, RestCountry | null] = [
    countries.find(country => country.cca3 === selectedCodes[0]) ?? null,
    countries.find(country => country.cca3 === selectedCodes[1]) ?? null,
  ];
  const firstCountry = pair[0];
  const secondCountry = pair[1];
  const metrics = useMemo(() => [
    { label: 'Population', value: (country: RestCountry) => country.population?.toLocaleString() ?? 'Not available' },
    { label: 'Land area', value: (country: RestCountry) => country.area ? `${country.area.toLocaleString()} km²` : 'Not available' },
    { label: 'Capital', value: (country: RestCountry) => country.capital?.join(', ') ?? 'Not available' },
    { label: 'Region', value: (country: RestCountry) => country.subregion ? `${country.region} · ${country.subregion}` : country.region ?? 'Not available' },
    { label: 'Languages', value: (country: RestCountry) => Object.values(country.languages ?? {}).join(', ') || 'Not available' },
    { label: 'Currencies', value: (country: RestCountry) => Object.values(country.currencies ?? {}).map(item => item.name).join(', ') || 'Not available' },
  ], []);
  const comparisonRows = firstCountry && secondCountry
    ? metrics.map(metric => ({
      label: metric.label,
      left: metric.value(firstCountry),
      right: metric.value(secondCountry),
    }))
    : [];

  function choose(code: string) {
    setSelected(current => {
      const next: [string | null, string | null] = [
        current[0] ?? countries[0]?.cca3 ?? null,
        current[1] ?? countries[1]?.cca3 ?? null,
      ];
      if (next[1 - activeSlot] === code) return next;
      next[activeSlot] = code;
      return next;
    });
    setActiveSlot(current => current === 0 ? 1 : 0);
    setCountrySearch('');
    setSelectorVisible(false);
  }

  const filteredCountries = countries.filter(country => {
    const search = countrySearch.trim().toLocaleLowerCase();
    return !search || [
      country.name.common,
      country.name.official,
      country.cca3,
      country.capital?.join(' '),
      country.region,
    ].some(value => value?.toLocaleLowerCase().includes(search));
  });

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[20], paddingBottom: 112 }}>
      <BrandHeader compact showBack />
      <ScreenIntro eyebrow="Field study / side by side" title="Compare destinations" description="Compare verified facts from your cached country atlas." />
      <View style={{ flexDirection: 'row', gap: spacing[12] }}>
        {[0, 1].map(index => (
          <Pressable key={index} onPress={() => setActiveSlot(index as 0 | 1)} style={{ flex: 1, height: 118, justifyContent: 'flex-end', overflow: 'hidden', borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: activeSlot === index ? colors.accent : colors.border }}>
            {pair[index] ? <DestinationImage country={pair[index]} style={{ position: 'absolute', width: '100%', height: '100%' }} /> : null}
            <View style={{ padding: spacing[12], backgroundColor: 'rgba(9,13,11,0.72)' }}>
              <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10 }}>DESTINATION {index === 0 ? 'A' : 'B'}</Text>
              <Text numberOfLines={1} style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: 17, marginTop: 4 }}>
                {pair[index]?.name.common ?? 'Choose country'}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
      {pair[0] && pair[1] ? (
        <View style={{ borderRadius: radii[16], borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
          {comparisonRows.map((row, index) => (
            <View key={row.label} style={{ minHeight: 72, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing[12], backgroundColor: index % 2 ? colors.background : colors.surface }}>
              <Text style={{ flex: 1, color: colors.secondary, fontSize: 12 }}>{row.label}</Text>
              <Text numberOfLines={2} style={{ flex: 1.2, color: colors.text, textAlign: 'center', fontSize: 12 }}>{row.left}</Text>
              <Text numberOfLines={2} style={{ flex: 1.2, color: colors.text, textAlign: 'right', fontSize: 12 }}>{row.right}</Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={{ padding: 18, borderRadius: radii[16], backgroundColor: colors.surface }}>
          <Text style={{ color: colors.secondary }}>Select two destinations to compare their verified country data.</Text>
        </View>
      )}
      <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20 }}>Select destination {activeSlot === 0 ? 'A' : 'B'}</Text>
      <View style={{ flexDirection: 'row', gap: spacing[12] }}>
        {([0, 1] as const).map(slot => {
          const country = pair[slot];
          return (
            <Pressable
              key={slot}
              accessibilityRole="button"
              accessibilityLabel={`Choose destination ${slot === 0 ? 'A' : 'B'}${country ? `, currently ${country.name.common}` : ''}`}
              accessibilityState={{ expanded: selectorVisible && activeSlot === slot }}
              onPress={() => {
                setActiveSlot(slot);
                setCountrySearch('');
                setSelectorVisible(true);
              }}
              style={{ flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderRadius: radii[12], backgroundColor: colors.surface, borderWidth: 1, borderColor: activeSlot === slot ? colors.accent : colors.border }}
            >
              <View>
                <Text style={{ color: colors.secondary, fontSize: 10, fontFamily: typography.mono }}>DESTINATION {slot === 0 ? 'A' : 'B'}</Text>
                <Text numberOfLines={1} style={{ maxWidth: 130, color: colors.text, fontWeight: '700', marginTop: 3 }}>{country?.name.common ?? 'Choose country'}</Text>
              </View>
              <Feather name="chevron-down" size={18} color={colors.accent} />
            </Pressable>
          );
        })}
      </View>
      <Modal visible={selectorVisible} transparent animationType="fade" onRequestClose={() => {
        setSelectorVisible(false);
        setCountrySearch('');
      }}>
        <View style={{ flex: 1, justifyContent: 'center', paddingTop: Math.max(insets.top, spacing[20]), paddingRight: Math.max(insets.right, spacing[20]), paddingBottom: Math.max(insets.bottom, spacing[20]), paddingLeft: Math.max(insets.left, spacing[20]), backgroundColor: 'rgba(0,0,0,0.78)' }}>
          <View style={{ maxHeight: '85%', borderRadius: radii[24], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: spacing[12] }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20, fontWeight: '700' }}>
              Choose destination {activeSlot === 0 ? 'A' : 'B'}
            </Text>
            <TextInput
              accessibilityLabel="Search countries"
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setCountrySearch}
              placeholder="Search countries or capitals"
              placeholderTextColor={colors.secondary}
              value={countrySearch}
              style={{ minHeight: 48, borderRadius: radii[12], borderWidth: 1, borderColor: colors.border, color: colors.text, paddingHorizontal: 14 }}
            />
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
              {filteredCountries.map(country => {
                const isSelected = selectedCodes[activeSlot] === country.cca3;
                const usedByOtherSlot = selectedCodes[1 - activeSlot] === country.cca3;
                return (
                  <Pressable
                    key={country.cca3}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected, disabled: usedByOtherSlot }}
                    disabled={usedByOtherSlot}
                    onPress={() => choose(country.cca3)}
                    style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: usedByOtherSlot ? 0.45 : 1 }}
                  >
                    <View>
                      <Text style={{ color: colors.text, fontWeight: isSelected ? '700' : '500' }}>{country.name.common}</Text>
                      <Text style={{ color: colors.secondary, fontSize: 11 }}>{country.capital?.[0] ?? country.region}</Text>
                    </View>
                    <Text style={{ color: isSelected ? colors.accent : colors.secondary, fontWeight: '700' }}>
                      {isSelected ? 'Selected' : usedByOtherSlot ? 'In use' : 'Select'}
                    </Text>
                  </Pressable>
                );
              })}
              {filteredCountries.length === 0 ? (
                <Text style={{ color: colors.secondary, padding: spacing[16] }}>No matching countries found.</Text>
              ) : null}
            </ScrollView>
            <Pressable accessibilityRole="button" onPress={() => {
              setSelectorVisible(false);
              setCountrySearch('');
            }} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.accent, fontWeight: '700' }}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}
