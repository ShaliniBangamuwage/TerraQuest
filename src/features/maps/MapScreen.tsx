import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppTabParamList, RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import { trackTravelInterest } from '../../services/api/reels';
import { useTheme } from '../../theme/ThemeProvider';
import { useState } from 'react';
import { BrandHeader, DestinationImage, PixabayPhotoImage, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';

type Props = CompositeScreenProps<
  BottomTabScreenProps<AppTabParamList, 'Atlas'>,
  NativeStackScreenProps<RootStackParamList>
>;

export function MapScreen({ navigation }: Props) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const items = useAppSelector(state => state.countries.items);
  const userId = useAppSelector(state => state.auth.user?.id);
  const [selectedRegion, setSelectedRegion] = useState('All');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [mapZoom, setMapZoom] = useState(1);
  const [mapOffset, setMapOffset] = useState({ x: 0, y: 0 });
  const [interestError, setInterestError] = useState<string | null>(null);
  const regions = ['Africa', 'Americas', 'Asia', 'Europe', 'Oceania'];
  const atlasCountries = items.filter(country =>
    selectedRegion === 'All' || country.region === selectedRegion,
  );
  const visibleCountries = atlasCountries.slice(0, 12);
  const plottedCountries = atlasCountries.filter(country => country.latlng?.length === 2).slice(0, 160);
  const selectedCountry = items.find(country => country.cca3 === selectedCode) ?? null;
  function panMap(direction: 'north' | 'south' | 'east' | 'west') {
    const movement = {
      north: { x: 0, y: 24 },
      south: { x: 0, y: -24 },
      east: { x: -24, y: 0 },
      west: { x: 24, y: 0 },
    }[direction];
    setMapOffset(current => ({
      x: Math.max(-180, Math.min(180, current.x + movement.x)),
      y: Math.max(-180, Math.min(180, current.y + movement.y)),
    }));
  }
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[20], paddingBottom: 128 }}>
      <BrandHeader compact />
      <ScreenIntro eyebrow="Offline field atlas" title="The world, plotted" description="Explore country coordinates from your cached catalogue." />
      <View accessibilityLabel="Interactive country coordinate map" style={{ height: layout.isDesktop ? 500 : layout.isTablet ? 400 : 320, borderRadius: radii[28], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.elevated, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, transform: [{ translateX: mapOffset.x }, { translateY: mapOffset.y }, { scale: mapZoom }] }}>
          {[1, 2, 3].map(line => (
            <View key={`horizontal-${line}`} style={{ position: 'absolute', top: `${line * 25}%`, left: 0, right: 0, height: 1, backgroundColor: colors.border }} />
          ))}
          {[1, 2, 3].map(line => (
            <View key={`vertical-${line}`} style={{ position: 'absolute', left: `${line * 25}%`, top: 0, bottom: 0, width: 1, backgroundColor: colors.border }} />
          ))}
          {plottedCountries.map(country => {
            const [latitude, longitude] = country.latlng ?? [0, 0];
            const left = Math.max(3, Math.min(97, ((longitude + 180) / 360) * 100));
            const top = Math.max(10, Math.min(92, ((90 - latitude) / 180) * 100));
            return (
              <Pressable
                key={country.cca3}
                accessibilityRole="button"
                accessibilityLabel={`Map point: ${country.name.common}`}
                onPress={() => setSelectedCode(country.cca3)}
                style={{ position: 'absolute', left: `${left}%`, top: `${top}%`, width: 28, height: 28, marginLeft: -14, marginTop: -14, borderRadius: radii.pill, backgroundColor: country.cca3 === selectedCode ? colors.accent : `${colors.accent}99`, borderWidth: 1, borderColor: colors.background, alignItems: 'center', justifyContent: 'center' }}
              >
                <View style={{ width: 6, height: 6, borderRadius: radii.pill, backgroundColor: colors.background }} />
              </Pressable>
            );
          })}
        </View>
        <View style={{ position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10 }}>FIELD ATLAS / {selectedRegion.toUpperCase()}</Text>
          <Text accessibilityLabel={`Map zoom ${Math.round(mapZoom * 100)} percent`} style={{ color: colors.secondary, fontFamily: typography.mono, fontSize: 10 }}>LAT / LON · {Math.round(mapZoom * 100)}%</Text>
        </View>
        <View style={{ position: 'absolute', top: 36, right: 10, padding: 6, gap: 4, borderRadius: radii[12], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Zoom in on atlas" disabled={mapZoom >= 3} onPress={() => setMapZoom(value => Math.min(3, value * 1.25))} style={{ minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center', opacity: mapZoom >= 3 ? 0.45 : 1 }}>
              <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 18 }}>+</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Zoom out on atlas" disabled={mapZoom <= 1} onPress={() => setMapZoom(value => Math.max(1, value / 1.25))} style={{ minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center', opacity: mapZoom <= 1 ? 0.45 : 1 }}>
              <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 18 }}>−</Text>
            </Pressable>
          </View>
          {(['north', 'west', 'east', 'south'] as const).map(direction => (
            <Pressable key={direction} accessibilityRole="button" accessibilityLabel={`Pan atlas ${direction}`} onPress={() => panMap(direction)} style={{ minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.text, fontWeight: '700' }}>{({ north: 'N', west: 'W', east: 'E', south: 'S' })[direction]}</Text>
            </Pressable>
          ))}
        </View>
        {interestError ? <Text accessibilityRole="alert" style={{ color: colors.offline }}>{interestError}</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={selectedCountry ? `Open ${selectedCountry.name.common} details` : 'Explore plotted destinations'}
          onPress={() => selectedCountry && navigation.navigate('CountryDetails', { countryCode: selectedCountry.cca3 })}
          style={{ position: 'absolute', left: 12, bottom: 12, borderRadius: radii[12], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 8 }}
        >
          <Text style={{ color: colors.text, fontFamily: typography.heading }}>
            {selectedCountry?.name.common ?? `${plottedCountries.length} plotted destinations`}
          </Text>
          <Text style={{ color: colors.secondary, fontSize: 10 }}>
            {selectedCountry?.latlng ? `${selectedCountry.latlng[0]}°, ${selectedCountry.latlng[1]}°` : `${items.length} cached countries · offline atlas`}
          </Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {['All', ...regions].map(region => (
          <Pressable key={region} accessibilityRole="button" onPress={() => setSelectedRegion(region)} style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: radii.pill, backgroundColor: selectedRegion === region ? colors.accent : colors.surface, borderWidth: 1, borderColor: selectedRegion === region ? colors.accent : colors.border, justifyContent: 'center' }}>
            <Text style={{ color: selectedRegion === region ? colors.onAccent : colors.text, fontWeight: '700' }}>{region}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[12] }}>
        {regions.map(region => {
          const count = items.filter(country => country.region === region).length;
          return (
            <Pressable key={region} accessibilityRole="button" onPress={() => {
              setSelectedRegion(region);
              if (userId) void trackTravelInterest(userId, 'ATLAS_REGION', { region })
                .catch(error => setInterestError(error instanceof Error ? error.message : 'Atlas preference sync failed.'));
            }} style={{ height: 108, flexBasis: layout.isDesktop ? '18%' : layout.isTablet ? '30%' : '47%', flexGrow: 1, borderRadius: radii[16], overflow: 'hidden', backgroundColor: selectedRegion === region ? colors.elevated : colors.surface, borderWidth: 1, borderColor: selectedRegion === region ? colors.accent : colors.border, justifyContent: 'flex-end' }}>
              <PixabayPhotoImage query={`${region} travel landscape`} style={{ position: 'absolute', width: '100%', height: '100%' }} />
              <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(7,12,10,0.42)' }} />
              <View style={{ padding: spacing[12], flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: 16 }}>{region}</Text>
                <Text style={{ color: colors.accent, fontFamily: typography.mono }}>{count}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20 }}>
        {selectedRegion === 'All' ? 'Places on the atlas' : `${selectedRegion} destinations`}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[12] }}>
        {visibleCountries.map(country => (
          <Pressable
            key={country.cca3}
            accessibilityRole="button"
            accessibilityLabel={`Open ${country.name.common} country profile`}
            onPress={() => navigation.navigate('CountryDetails', { countryCode: country.cca3 })}
            style={{ flexBasis: layout.isDesktop ? '23%' : layout.isTablet ? '31%' : '47%', flexGrow: 1, maxWidth: layout.isDesktop ? 320 : undefined, height: 190, borderRadius: radii[20], overflow: 'hidden', backgroundColor: colors.surface, borderWidth: 1, borderColor: country.cca3 === selectedCode ? colors.accent : colors.border }}
          >
            <DestinationImage country={country} style={{ position: 'absolute', width: '100%', height: '100%' }} />
            <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(7,12,10,0.28)' }} />
            <View style={{ position: 'absolute', left: spacing[12], right: spacing[12], bottom: spacing[12], gap: 4 }}>
              <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 0.8 }}>{country.region?.toUpperCase() ?? 'ATLAS'}</Text>
              <Text numberOfLines={1} style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: 18, fontWeight: '700' }}>{country.name.common}</Text>
              <Text numberOfLines={1} style={{ color: '#E8ECE4', fontSize: 12 }}>{country.capital?.[0] ?? country.subregion ?? country.cca3}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}
