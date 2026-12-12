import { useEffect, useMemo, useState } from 'react';
import { Feather } from '@expo/vector-icons';
import { ActivityIndicator, FlatList, Modal, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppTabParamList, RootStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { loadFavourites } from './favouritesSlice';
import { CountryCard } from '../discovery/DiscoveryScreens';
import { BrandHeader, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { useTheme } from '../../theme/ThemeProvider';
import { getLayout } from '../../theme/tokens';

type StackProps = NativeStackScreenProps<RootStackParamList, 'Favourites'>;
type ContentProps = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'Favourites'>;
  showBack: boolean;
};

function FavouritesContent({ navigation, showBack }: ContentProps) {
  const dispatch = useAppDispatch();
  const { items, loading, syncError } = useAppSelector(state => state.favourites);
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'region'>('name');
  const [sortOpen, setSortOpen] = useState(false);
  const filtered = useMemo(() => items
    .filter(item => item.name.common.toLowerCase().includes(query.toLowerCase()))
    .slice()
    .sort((a, b) => sortBy === 'region'
      ? `${a.region ?? ''}-${a.name.common}`.localeCompare(`${b.region ?? ''}-${b.name.common}`)
      : a.name.common.localeCompare(b.name.common)), [items, query, sortBy]);

  useEffect(() => { void dispatch(loadFavourites()); }, [dispatch]);

  return (
    <View style={{ flex: 1, width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', backgroundColor: colors.background, padding: layout.gutter, gap: spacing[20] }}>
      <BrandHeader compact showBack={showBack} showFavourites={false} />
      <ScreenIntro eyebrow="Your personal atlas" title="Field journal" description={`${items.length} saved ${items.length === 1 ? 'destination' : 'destinations'} · available offline`} />
      {syncError ? <Text accessibilityRole="alert" style={{ color: colors.offline, fontSize: 12 }}>{syncError}</Text> : null}
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search saved countries"
        placeholderTextColor={colors.secondary}
        style={{ height: 52, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: 18 }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[12] }}>
        <Text style={{ color: colors.secondary, fontSize: 12 }}>
          {filtered.length} {filtered.length === 1 ? 'destination' : 'destinations'}{showBack ? '' : ' in your field journal'}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Sort favourites by ${sortBy}`}
          onPress={() => setSortOpen(true)}
          style={{ minHeight: 44, minWidth: 128, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing[16], flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          <Feather name="sliders" size={15} color={colors.accent} />
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>{sortBy === 'name' ? 'Name' : 'Region'}</Text>
        </Pressable>
      </View>
      <Modal visible={sortOpen} transparent animationType="fade" onRequestClose={() => setSortOpen(false)}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close sort menu" onPress={() => setSortOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(7,12,10,0.62)', alignItems: 'center', justifyContent: 'center', padding: spacing[24] }}>
          <Pressable accessibilityRole="menu" onPress={() => undefined} style={{ width: '100%', maxWidth: 360, borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[16], gap: 8 }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18, marginBottom: 4 }}>Sort destinations</Text>
            {([
              ['name', 'Name'],
              ['region', 'Region, then name'],
            ] as const).map(([value, label]) => (
              <Pressable
                key={value}
                accessibilityRole="menuitem"
                accessibilityState={{ selected: sortBy === value }}
                onPress={() => { setSortBy(value); setSortOpen(false); }}
                style={{ minHeight: 48, borderRadius: radii[12], borderWidth: 1, borderColor: sortBy === value ? colors.accent : colors.border, backgroundColor: sortBy === value ? colors.accentSoft : colors.background, paddingHorizontal: spacing[16], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <Text style={{ color: colors.text, fontWeight: sortBy === value ? '700' : '500' }}>{label}</Text>
                {sortBy === value ? <Feather name="check" size={18} color={colors.accent} /> : null}
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
      {items.length === 0 && !loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: spacing[32], borderRadius: radii[24], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
          <View style={{ width: 68, height: 68, borderRadius: radii[20], backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 30 }}>✦</Text>
          </View>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 24, fontWeight: '700' }}>A journal waiting to be written.</Text>
          <Text style={{ color: colors.secondary, textAlign: 'center', maxWidth: 360, lineHeight: 21 }}>Save places that move you. Your personal atlas stays close—even when you&apos;re offline.</Text>
          <Pressable accessibilityRole="button" onPress={() => navigation.navigate('CountryExplorer')} style={{ minHeight: 48, paddingHorizontal: spacing[20], borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginTop: spacing[8] }}>
            <Text style={{ color: colors.onAccent, fontWeight: '700' }}>Find a destination</Text>
          </Pressable>
        </View>
      ) : filtered.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.secondary }}>No saved matches.</Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          numColumns={layout.columns}
          key={layout.columns}
          keyExtractor={item => item.cca3}
          columnWrapperStyle={{ gap: spacing[16] }}
          contentContainerStyle={{ gap: spacing[12], paddingBottom: 128 }}
          renderItem={({ item }) => (
            <View style={{ flex: 1 }}>
              <CountryCard country={item} onPress={() => navigation.navigate('CountryDetails', { countryCode: item.cca3 })} />
            </View>
          )}
        />
      )}
      {loading && items.length === 0 ? <ActivityIndicator accessibilityLabel="Loading saved destinations" color={colors.accent} /> : null}
    </View>
  );
}

export function FavouritesScreen({ navigation }: StackProps) {
  return <FavouritesContent navigation={navigation} showBack />;
}

export function FavouritesTabScreen({
  navigation,
}: BottomTabScreenProps<AppTabParamList, 'Favourites'>) {
  const parentNavigation = navigation.getParent<NativeStackNavigationProp<RootStackParamList, 'Favourites'>>();
  if (!parentNavigation) throw new Error('The Favourites tab requires the authenticated root navigator.');
  return <FavouritesContent navigation={parentNavigation} showBack={false} />;
}
