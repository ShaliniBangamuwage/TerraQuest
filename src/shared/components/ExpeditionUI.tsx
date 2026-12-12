import { useEffect, useState } from 'react';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, Pressable, Text, View, useWindowDimensions, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppSelector } from '../../app/hooks';
import type { RootStackParamList } from '../../navigation/types';
import type { RestCountry } from '../../services/api/restCountries';
import { getPixabayPhotos, type PixabayPhoto } from '../../services/api/pixabayMedia';
import { useTheme } from '../../theme/ThemeProvider';
import { atlasBackgroundGradients } from '../../theme/tokens';

export function AtlasBackground() {
  const { colors, isDark } = useTheme();
  const { width, height } = useWindowDimensions();
  const mapHeight = Math.min(height, Math.max(width / 2, 200));
  const mapTop = Math.max(0, (height - mapHeight) / 2);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.ocean }}>
      <Image
        accessibilityIgnoresInvertColors
        source={require('../../../assets/atlas-world-map.png')}
        resizeMode="stretch"
        style={{ position: 'absolute', top: mapTop, left: 0, width, height: mapHeight, opacity: isDark ? 1 : 0.23 }}
      />
      <LinearGradient
        colors={isDark ? atlasBackgroundGradients.dark : atlasBackgroundGradients.light}
        locations={[0, 0.55, 1]}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      />
    </View>
  );
}

export function GlassCard({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors, radii } = useTheme();
  return (
    <View style={[
      { borderRadius: radii[20], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
      style,
    ]}>
      {children}
    </View>
  );
}

const destinationPhotos: Record<string, string> = {
  AUS: 'https://images.unsplash.com/photo-1506973035872-a4ec16b8e8d9?auto=format&fit=crop&w=1200&q=85',
  BRA: 'https://images.unsplash.com/photo-1483729558449-99ef09a8c325?auto=format&fit=crop&w=1200&q=85',
  CHE: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=1200&q=85',
  ESP: 'https://images.unsplash.com/photo-1539037116277-4db20889f2d4?auto=format&fit=crop&w=1200&q=85',
  FRA: 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=1200&q=85',
  GRC: 'https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=1200&q=85',
  IDN: 'https://images.unsplash.com/photo-1537996194471-e657df975ab4?auto=format&fit=crop&w=1200&q=85',
  IND: 'https://images.unsplash.com/photo-1524492412937-b28074a5d7da?auto=format&fit=crop&w=1200&q=85',
  ISL: 'https://images.unsplash.com/photo-1476610182048-b716b8518aae?auto=format&fit=crop&w=1200&q=85',
  ITA: 'https://images.unsplash.com/photo-1516483638261-f4dbaf036963?auto=format&fit=crop&w=1200&q=85',
  JPN: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1200&q=85',
  MEX: 'https://images.unsplash.com/photo-1518638150340-f706e86654de?auto=format&fit=crop&w=1200&q=85',
  NOR: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1200&q=85',
  NZL: 'https://images.unsplash.com/photo-1469521669194-babb45599def?auto=format&fit=crop&w=1200&q=85',
  PER: 'https://images.unsplash.com/photo-1526392060635-9d6019884377?auto=format&fit=crop&w=1200&q=85',
  THA: 'https://images.unsplash.com/photo-1528181304800-259b08848526?auto=format&fit=crop&w=1200&q=85',
  TUR: 'https://images.unsplash.com/photo-1524231757912-21f4fe3a7200?auto=format&fit=crop&w=1200&q=85',
  USA: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=85',
  ZAF: 'https://images.unsplash.com/photo-1516026672322-bc52d61a55d5?auto=format&fit=crop&w=1200&q=85',
};

export function BrandHeader({
  compact = false,
  showBack = false,
  showFavourites = true,
  onImage = false,
}: {
  compact?: boolean;
  showBack?: boolean;
  showFavourites?: boolean;
  onImage?: boolean;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const authenticated = useAppSelector(state => !!state.auth.user);
  const brandTextColor = onImage ? '#FFFFFF' : colors.text;
  const brandSecondaryColor = onImage ? '#F1F1E9' : colors.secondary;
  return (
    <View style={{
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing[12],
      ...(onImage ? {
        borderRadius: radii[16],
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.16)',
        backgroundColor: 'rgba(7,12,10,0.72)',
        paddingHorizontal: spacing[12],
        paddingVertical: spacing[8],
      } : {}),
    }}>
      {showBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Main')}
          style={{ width: 44, height: 44, borderRadius: radii[14], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
        >
          <Feather name="arrow-left" size={19} color={colors.text} />
        </Pressable>
      ) : null}
      <View style={{ width: compact ? 40 : 48, height: compact ? 40 : 48, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
        <Image
          accessibilityLabel="TerraQuest logo"
          source={require('../../../assets/terraquest-compass-logo.png')}
          resizeMode="contain"
          style={{ width: compact ? 36 : 44, height: compact ? 36 : 44, borderRadius: radii[12] }}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: brandTextColor, fontFamily: typography.heading, fontSize: compact ? 17 : 20, fontWeight: '900', letterSpacing: 1.1 }}>
          TERRA<Text style={{ color: onImage ? '#D4FA75' : colors.highlight }}>QUEST</Text>
        </Text>
        {!compact ? (
          <Text style={{ color: brandSecondaryColor, fontFamily: typography.mono, fontSize: 9, letterSpacing: 1, marginTop: 2 }}>
            EXPLORE  ·  DISCOVER  ·  PLAN  ·  GO
          </Text>
        ) : null}
      </View>
      {authenticated && showFavourites ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open favourites"
          onPress={() => navigation.navigate('Favourites')}
          style={{ width: 44, height: 44, borderRadius: radii[14], backgroundColor: onImage ? 'rgba(7,12,10,0.72)' : colors.surface, borderWidth: 1, borderColor: onImage ? 'rgba(255,255,255,0.24)' : colors.border, alignItems: 'center', justifyContent: 'center' }}
        >
          <Feather name="heart" size={19} color={onImage ? '#D4FA75' : colors.accent} />
        </Pressable>
      ) : <Feather name="navigation" size={19} color={onImage ? '#D4FA75' : colors.accent} />}
    </View>
  );
}

export function ScreenIntro({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description?: string;
}) {
  const { colors, spacing, typography } = useTheme();
  const { width } = useWindowDimensions();
  const titleSize = width < 360 ? 26 : width < 400 ? 29 : 32;
  return (
    <View style={{ gap: spacing[4] }}>
      <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 11, letterSpacing: 1.2 }}>
        {eyebrow.toUpperCase()}
      </Text>
      <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: titleSize, lineHeight: titleSize * 1.2, fontWeight: '700' }}>
        {title}
      </Text>
      {description ? <Text style={{ color: colors.secondary, lineHeight: 21 }}>{description}</Text> : null}
    </View>
  );
}

export function SkeletonBlock({
  height = 12,
  width = '100%',
  style,
}: {
  height?: number;
  width?: number | '100%' | '75%' | '50%' | '25%';
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, radii } = useTheme();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
      style={[
        { width, height, borderRadius: radii[8], backgroundColor: colors.elevated },
        style,
      ]}
    />
  );
}

export function DestinationImage({
  country,
  style,
}: {
  country: RestCountry;
  style: StyleProp<ImageStyle>;
}) {
  const photo = destinationPhotos[country.cca3];
  const [pixabayPhoto, setPixabayPhoto] = useState<PixabayPhoto | null>(null);
  const [failedPhoto, setFailedPhoto] = useState<{ countryCode: string; uri: string } | null>(null);
  const [photoRequested, setPhotoRequested] = useState(false);
  useEffect(() => {
    if (!photoRequested) return;
    let active = true;
    void getPixabayPhotos(`${country.name.common} ${country.region ?? ''} travel landmark`, 4)
      .then(items => { if (active) setPixabayPhoto(items[0] ?? null); })
      .catch(() => { if (active) setPixabayPhoto(null); });
    return () => { active = false; };
  }, [country.cca3, country.name.common, country.region, photoRequested]);
  const photoFailed = failedPhoto?.countryCode === country.cca3 && failedPhoto.uri === photo;
  const image = pixabayPhoto?.url ?? (!photoFailed && photo ? photo : country.flags?.png ?? photo);
  return image ? (
    <>
      <Image
        source={{ uri: image }}
        style={style}
        resizeMode="cover"
        onLayout={() => setPhotoRequested(true)}
        onError={() => {
          if (pixabayPhoto) setPixabayPhoto(null);
          else if (!photoFailed && photo && country.flags?.png) {
            setFailedPhoto({ countryCode: country.cca3, uri: photo });
          }
        }}
      />
      {pixabayPhoto ? (
        <View pointerEvents="none" style={{ position: 'absolute', right: 6, bottom: 5, maxWidth: '80%', borderRadius: 6, backgroundColor: 'rgba(7,12,10,0.68)', paddingHorizontal: 6, paddingVertical: 3 }}>
          <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 9 }}>Photo: {pixabayPhoto.creator} · Pixabay</Text>
        </View>
      ) : null}
    </>
  ) : null;
}

export function PixabayPhotoImage({
  query,
  style,
}: {
  query: string;
  style: StyleProp<ImageStyle>;
}) {
  const { colors, radii } = useTheme();
  const [photo, setPhoto] = useState<PixabayPhoto | null>(null);
  const [failedId, setFailedId] = useState<number | null>(null);
  const [photoRequested, setPhotoRequested] = useState(false);

  useEffect(() => {
    if (!photoRequested) return;
    let active = true;
    void getPixabayPhotos(query, 4)
      .then(items => { if (active) setPhoto(items[0] ?? null); })
      .catch(() => { if (active) setPhoto(null); });
    return () => { active = false; };
  }, [query, photoRequested]);

  return photo && failedId !== photo.id ? (
    <>
      <Image source={{ uri: photo.url }} style={style} resizeMode="cover" onLayout={() => setPhotoRequested(true)} onError={() => setFailedId(photo.id)} />
      <View pointerEvents="none" style={{ position: 'absolute', right: 8, bottom: 8, borderRadius: radii[8], backgroundColor: 'rgba(7,12,10,0.7)', paddingHorizontal: 7, paddingVertical: 4 }}>
        <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 9 }}>Photo: {photo.creator} · Pixabay</Text>
      </View>
    </>
  ) : (
    <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.elevated }} />
  );
}
