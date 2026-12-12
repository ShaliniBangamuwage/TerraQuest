import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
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
  const filtered = useMemo(() => items.filter(item => item.name.common.toLowerCase().includes(query.toLowerCase())), [items, query]);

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
