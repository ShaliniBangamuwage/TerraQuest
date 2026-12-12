import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import type { CompositeScreenProps } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppTabParamList, RootStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { setThemePreference, type ThemePreference } from '../../app/preferencesSlice';
import { clearAuthenticatedUser, logout, updateAuthenticatedUser } from '../auth/authSlice';
import { createCollection, loadCollections, removeCollection, renameCollection } from '../collections/collectionsSlice';
import { AppButton } from '../../shared/components/AppButton';
import { authenticatedJson, cacheAuthenticatedUser, clearCachedAuthenticatedUser } from '../../services/api/backendApi';
import { listJournalEntries, listTrips, type TravelJournalEntry, type Trip } from '../../services/travelStorage';
import {
  clearReelHistory,
  fetchReelHistory,
  fetchReelPreferences,
  fetchSavedReels,
  removeSavedReel as removeSavedReelApi,
  resetReelRecommendations,
  saveReelPreferences,
  type PersonalizedReel,
  type ReelPreference,
  type ReelHistoryResponse,
} from '../../services/api/reels';
import { clearSessionCredentials } from '../../services/storage/secureSessionStorage';
import { clearCachedCountries } from '../../services/repositories/countryRepository';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, GlassCard } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';

type ProfileProps = CompositeScreenProps<
  BottomTabScreenProps<AppTabParamList, 'Profile'>,
  NativeStackScreenProps<RootStackParamList>
>;

type ProfileSectionId = 'journey' | 'essentials' | 'preferences' | 'account';

function ProfileAccordion({
  title,
  subtitle,
  icon,
  expanded,
  onPress,
  children,
}: {
  title: string;
  subtitle: string;
  icon: ComponentProps<typeof Feather>['name'];
  expanded: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <GlassCard style={{ padding: spacing[12], gap: expanded ? spacing[12] : 0 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={onPress} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing[12] }}>
        <View style={{ width: 42, height: 42, borderRadius: radii[14], backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name={icon} size={19} color={colors.accent} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 16, fontWeight: '800' }}>{title}</Text>
          <Text numberOfLines={2} style={{ color: colors.secondary, fontSize: 11 }}>{subtitle}</Text>
        </View>
        <Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={19} color={colors.secondary} />
      </Pressable>
      {expanded ? <View style={{ gap: spacing[12] }}>{children}</View> : null}
    </GlassCard>
  );
}

function ProfileLinkRow({
  title,
  detail,
  icon,
  onPress,
}: {
  title: string;
  detail: string;
  icon: ComponentProps<typeof Feather>['name'];
  onPress: () => void;
}) {
  const { colors, spacing, radii } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing[12], borderRadius: radii[14], backgroundColor: colors.background, paddingHorizontal: spacing[12] }}>
      <Feather name={icon} size={18} color={colors.accent} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{title}</Text>
        <Text numberOfLines={2} style={{ color: colors.secondary, fontSize: 11 }}>{detail}</Text>
      </View>
      <Feather name="chevron-right" size={17} color={colors.secondary} />
    </Pressable>
  );
}

export function ProfileScreen({ navigation }: ProfileProps) {
  const dispatch = useAppDispatch();
  const auth = useAppSelector(state => state.auth);
  const favourites = useAppSelector(state => state.favourites);
  const countries = useAppSelector(state => state.countries);
  const collections = useAppSelector(state => state.collections);
  const preference = useAppSelector(state => state.preferences.theme);
  const ownerId = auth.user?.id ?? 'guest';
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const layout = getLayout(width);
  const [storedTheme, setStoredTheme] = useState<ThemePreference>(preference);
  const [collectionName, setCollectionName] = useState('');
  const [renamingCollectionId, setRenamingCollectionId] = useState<string | null>(null);
  const [renamedCollectionName, setRenamedCollectionName] = useState('');
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [collectionsManagerOpen, setCollectionsManagerOpen] = useState(false);
  const creatingCollectionRef = useRef(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [profileName, setProfileName] = useState(auth.user?.fullName ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [accountError, setAccountError] = useState<string | null>(null);
  const [themeSyncError, setThemeSyncError] = useState<{ ownerId: string; message: string } | null>(null);
  const [accountBusy, setAccountBusy] = useState(false);
  const [reelPreferences, setReelPreferences] = useState({
    personalizedRecommendations: true,
    preferences: [] as ReelPreference[],
  });
  const [countryInterests, setCountryInterests] = useState('');
  const [regionInterests, setRegionInterests] = useState('');
  const [categoryInterests, setCategoryInterests] = useState('');
  const [savedReels, setSavedReels] = useState<PersonalizedReel[]>([]);
  const [watchHistoryCount, setWatchHistoryCount] = useState(0);
  const [watchHistory, setWatchHistory] = useState<ReelHistoryResponse['items']>([]);
  const [reelSettingsBusy, setReelSettingsBusy] = useState(false);
  const [reelSettingsError, setReelSettingsError] = useState<string | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Record<ProfileSectionId, boolean>>({
    journey: true,
    essentials: false,
    preferences: false,
    account: false,
  });
  const [editingProfile, setEditingProfile] = useState(false);
  const [profilePhotoUri, setProfilePhotoUri] = useState<string | null>(auth.user?.avatarUrl ?? null);
  const [coverPhotoUri, setCoverPhotoUri] = useState<string | null>(null);
  const [profileMediaError, setProfileMediaError] = useState<string | null>(null);
  const [profileTravelData, setProfileTravelData] = useState<{
    ownerId: string;
    trips: Trip[];
    entries: TravelJournalEntry[];
  } | null>(null);
  const [profileDataError, setProfileDataError] = useState<{ ownerId: string; message: string } | null>(null);

  const profilePhotoKey = `terraquest.profile.photo.v1.${ownerId}`;
  const coverPhotoKey = `terraquest.profile.cover.v1.${ownerId}`;

  useEffect(() => {
    void dispatch(loadCollections());
    let active = true;
    const themeKey = `terraquest.theme.${ownerId}`;
    void AsyncStorage.getItem(themeKey).then(value => {
      if (active && (value === 'light' || value === 'dark' || value === 'system')) {
        dispatch(setThemePreference(value));
        setStoredTheme(value);
      }
    }).catch(() => {
      if (active) setThemeSyncError({ ownerId, message: 'The saved appearance preference could not be loaded.' });
    });
    void AsyncStorage.getItem(`terraquest.notifications.${ownerId}`).then(value => {
      if (active) setNotificationsEnabled(value === 'true');
    });
    if (ownerId !== 'guest') {
      void Promise.all([fetchReelPreferences(), fetchSavedReels(), fetchReelHistory()])
        .then(([preferencesResponse, savedResponse, historyResponse]) => {
          if (!active) return;
          setReelPreferences(preferencesResponse);
          setSavedReels(savedResponse);
          setWatchHistoryCount(historyResponse.items.length);
          setWatchHistory(historyResponse.items);
          setCountryInterests(preferencesResponse.preferences.filter(item => item.kind === 'country').map(item => item.value).join(', '));
          setRegionInterests(preferencesResponse.preferences.filter(item => item.kind === 'region').map(item => item.value).join(', '));
          setCategoryInterests(preferencesResponse.preferences.filter(item => item.kind === 'category' || item.kind === 'interest').map(item => item.value).join(', '));
        })
        .catch(error => {
          if (active) setReelSettingsError(error instanceof Error ? error.message : 'TerraReels settings could not be loaded.');
        });
      void authenticatedJson<{ preferences?: { theme?: ThemePreference } }>('/users/me')
        .then(profile => {
          const value = profile.preferences?.theme;
          if (active && (value === 'light' || value === 'dark' || value === 'system')) {
            dispatch(setThemePreference(value));
            setStoredTheme(value);
            void AsyncStorage.setItem(themeKey, value);
          }
        })
        .catch(() => {
          if (active) setThemeSyncError({ ownerId, message: 'Using the appearance preference saved on this device.' });
        });
    }
    return () => { active = false; };
  }, [dispatch, ownerId]);

  useEffect(() => {
    let active = true;
    void Promise.all([listTrips(ownerId), listJournalEntries(ownerId)])
      .then(([trips, entries]) => {
        if (!active) return;
        setProfileTravelData({ ownerId, trips, entries });
      })
      .catch(error => {
        if (active) setProfileDataError({
          ownerId,
          message: error instanceof Error ? error.message : 'Travel statistics could not be loaded.',
        });
      });
    return () => { active = false; };
  }, [ownerId]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      AsyncStorage.getItem(profilePhotoKey),
      AsyncStorage.getItem(coverPhotoKey),
    ]).then(([photo, cover]) => {
      if (!active) return;
      setProfilePhotoUri(photo ?? auth.user?.avatarUrl ?? null);
      setCoverPhotoUri(cover);
    }).catch(() => {
      if (active) setProfileMediaError('Saved profile photos could not be loaded.');
    });
    return () => { active = false; };
  }, [auth.user?.avatarUrl, coverPhotoKey, profilePhotoKey]);

  function toggleSection(section: ProfileSectionId) {
    setExpandedSections(current => ({ ...current, [section]: !current[section] }));
  }

  function openProfileEditor() {
    setProfileName(auth.user?.fullName ?? '');
    setExpandedSections(current => ({ ...current, account: true }));
    setEditingProfile(true);
  }

  async function pickProfileImage(target: 'profile' | 'cover') {
    setProfileMediaError(null);
    try {
      const selected = await DocumentPicker.getDocumentAsync({
        type: 'image/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      const uri = selected.canceled ? null : selected.assets[0]?.uri;
      if (!uri) return;
      const key = target === 'profile' ? profilePhotoKey : coverPhotoKey;
      await AsyncStorage.setItem(key, uri);
      if (target === 'profile') setProfilePhotoUri(uri);
      else setCoverPhotoUri(uri);
    } catch (error) {
      setProfileMediaError(error instanceof Error ? error.message : 'The selected photo could not be saved.');
    }
  }

  function addCollection() {
    const name = collectionName.trim();
    if (!name || collections.loading || creatingCollectionRef.current) return;
    creatingCollectionRef.current = true;
    setCreatingCollection(true);
    void dispatch(createCollection(name)).then(result => {
      if (createCollection.fulfilled.match(result)) setCollectionName('');
    }).finally(() => {
      creatingCollectionRef.current = false;
      setCreatingCollection(false);
    });
  }

  function startCollectionRename(id: string, name: string) {
    setRenamingCollectionId(id);
    setRenamedCollectionName(name);
  }

  function saveCollectionRename(id: string) {
    void dispatch(renameCollection({ id, name: renamedCollectionName })).then(result => {
      if (renameCollection.fulfilled.match(result)) setRenamingCollectionId(null);
    });
  }

  function chooseTheme(value: ThemePreference) {
    setStoredTheme(value);
    dispatch(setThemePreference(value));
    const themeKey = `terraquest.theme.${ownerId}`;
    setThemeSyncError(null);
    void AsyncStorage.setItem(themeKey, value).catch(() => {
      setThemeSyncError({ ownerId, message: 'Appearance changed for this session but could not be saved on this device.' });
    });
    if (ownerId !== 'guest') {
      void authenticatedJson('/users/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ theme: value }),
      }).then(() => setThemeSyncError(null)).catch(() => {
        setThemeSyncError({ ownerId, message: 'Appearance is saved on this device; account preference sync is unavailable.' });
      });
    }
  }

  function chooseNotifications(enabled: boolean) {
    setNotificationsEnabled(enabled);
    void AsyncStorage.setItem(`terraquest.notifications.${ownerId}`, enabled ? 'true' : 'false').catch(() => {
      setReelSettingsError('The notification preference could not be saved on this device.');
    });
  }

  function parsePreferenceList(kind: ReelPreference['kind'], values: string): ReelPreference[] {
    return values.split(',').map(value => value.trim()).filter(Boolean).map(value => ({ kind, value }));
  }

  async function saveTravelInterests() {
    setReelSettingsBusy(true);
    setReelSettingsError(null);
    try {
      const preferences = [
        ...parsePreferenceList('country', countryInterests),
        ...parsePreferenceList('region', regionInterests),
        ...parsePreferenceList('category', categoryInterests),
      ];
      const updated = await saveReelPreferences({
        personalizedRecommendations: reelPreferences.personalizedRecommendations,
        preferences,
      });
      setReelPreferences(updated);
    } catch (error) {
      setReelSettingsError(error instanceof Error ? error.message : 'Travel interests could not be saved.');
    } finally {
      setReelSettingsBusy(false);
    }
  }

  async function removeSavedReel(providerId: string) {
    setReelSettingsError(null);
    try {
      await removeSavedReelApi(providerId);
      setSavedReels(items => items.filter(item => item.providerId !== providerId));
    } catch (error) {
      setReelSettingsError(error instanceof Error ? error.message : 'This reel could not be removed from Saved.');
    }
  }

  async function clearHistory() {
    setReelSettingsBusy(true);
    setReelSettingsError(null);
    try {
      await clearReelHistory();
      setWatchHistoryCount(0);
      setWatchHistory([]);
    } catch (error) {
      setReelSettingsError(error instanceof Error ? error.message : 'Watch history could not be cleared.');
    } finally {
      setReelSettingsBusy(false);
    }
  }

  async function resetRecommendations() {
    setReelSettingsBusy(true);
    setReelSettingsError(null);
    try {
      await resetReelRecommendations();
      setReelSettingsError('Recommendation history reset. Your saved travel interests remain active.');
    } catch (error) {
      setReelSettingsError(error instanceof Error ? error.message : 'Recommendations could not be reset.');
    } finally {
      setReelSettingsBusy(false);
    }
  }

  async function clearLocalMediaMetadata() {
    setReelSettingsBusy(true);
    setReelSettingsError(null);
    try {
      const keys = await AsyncStorage.getAllKeys();
      const removable = keys.filter(key =>
        key.startsWith('terraquest.pixabay.v1.') ||
        key === `terraquest.reels.feed-cache.v1.${ownerId}`,
      );
      await Promise.all([
        clearCachedCountries(),
        removable.length ? AsyncStorage.multiRemove(removable) : Promise.resolve(),
      ]);
      setReelSettingsError('Cached country data and media metadata were cleared. Favourites, collections and queued actions were kept.');
    } catch (error) {
      setReelSettingsError(error instanceof Error ? error.message : 'Local media metadata could not be cleared.');
    } finally {
      setReelSettingsBusy(false);
    }
  }

  async function exportLocalBackup() {
      setAccountBusy(true);
      setAccountError(null);
      try {
        const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith('terraquest.'));
        const pairs = await AsyncStorage.multiGet(keys);
        const backup = {
          format: 'terraquest-local-backup',
          version: 1,
          exportedAt: new Date().toISOString(),
          entries: Object.fromEntries(pairs.filter(([, value]) => value !== null)),
        };
        const serialized = JSON.stringify(backup, null, 2);
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
          const blob = new Blob([serialized], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = `terraquest-backup-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
          URL.revokeObjectURL(url);
        } else {
          await Share.share({
            title: 'TerraQuest local backup',
            message: serialized,
          });
        }
      } catch (error) {
        setAccountError(error instanceof Error ? error.message : 'Local backup could not be exported.');
      } finally {
        setAccountBusy(false);
      }
    }

  async function importLocalBackup() {
      setAccountBusy(true);
      setAccountError(null);
      try {
        const selected = await DocumentPicker.getDocumentAsync({
          type: 'application/json',
          copyToCacheDirectory: true,
        });
        if (selected.canceled || !selected.assets[0]?.uri) return;
        const response = await fetch(selected.assets[0].uri);
        const text = await response.text();
        const parsed: unknown = JSON.parse(text);
        if (typeof parsed !== 'object' || parsed === null ||
            !('format' in parsed) || parsed.format !== 'terraquest-local-backup' ||
            !('entries' in parsed) || typeof parsed.entries !== 'object' || parsed.entries === null ||
            Array.isArray(parsed.entries)) {
          throw new Error('This is not a TerraQuest local backup.');
        }
        const entries = Object.entries(parsed.entries).filter(([key, value]) =>
          key.startsWith('terraquest.') && typeof value === 'string',
        );
        if (!entries.length) throw new Error('The backup does not contain TerraQuest local data.');
        await AsyncStorage.multiSet(entries);
        setAccountError('Local backup imported. Reload TerraQuest to use the restored local records.');
      } catch (error) {
        setAccountError(error instanceof Error ? error.message : 'Local backup could not be imported.');
      } finally {
        setAccountBusy(false);
    }
  }

  async function saveProfile() {
    const fullName = profileName.trim();
    if (fullName.length < 2) {
      setAccountError('Enter a name with at least two characters.');
      return;
    }
    setAccountBusy(true);
    setAccountError(null);
    try {
      const updated = await authenticatedJson<{ fullName: string }>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName }),
      });
      if (auth.user) {
        const user = { ...auth.user, fullName: updated.fullName };
        dispatch(updateAuthenticatedUser(user));
        await cacheAuthenticatedUser(user);
      }
      setEditingProfile(false);
    } catch (error) {
      setAccountError(error instanceof Error ? error.message : 'Unable to update your profile.');
    } finally {
      setAccountBusy(false);
    }
  }

  async function changePassword() {
    if (!currentPassword || newPassword.length < 10 || !/[a-z]/.test(newPassword) ||
      !/[A-Z]/.test(newPassword) || !/\d/.test(newPassword) || !/[^A-Za-z0-9]/.test(newPassword)) {
      setAccountError('Use a new password with 10+ characters, upper- and lowercase letters, a number, and a symbol.');
      return;
    }
    setAccountBusy(true);
    setAccountError(null);
    try {
      await authenticatedJson('/users/me/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      await clearCachedAuthenticatedUser();
      try {
        await clearSessionCredentials();
      } catch {
        setAccountError('Password changed, but saved device credentials could not be cleared.');
      }
      dispatch(clearAuthenticatedUser());
    } catch (error) {
      setAccountError(error instanceof Error ? error.message : 'Unable to change your password.');
    } finally {
      setAccountBusy(false);
    }
  }

  async function performAccountDeletion() {
    if (!deletePassword) {
      setAccountError('Enter your password to delete the account.');
      return;
    }
    setAccountBusy(true);
    setAccountError(null);
    try {
      await authenticatedJson('/users/me', {
        method: 'DELETE',
        body: JSON.stringify({ confirmation: 'DELETE', password: deletePassword }),
      });
      await clearCachedAuthenticatedUser();
      try {
        await clearSessionCredentials();
      } catch {
        setAccountError('Account deleted, but saved device credentials could not be cleared.');
      }
      dispatch(clearAuthenticatedUser());
    } catch (error) {
      setAccountError(error instanceof Error ? error.message : 'Unable to delete your account.');
    } finally {
      setAccountBusy(false);
    }
  }

  function confirmAccountDeletion() {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm('Permanently delete your TerraQuest account and all server data?')) {
        void performAccountDeletion();
      }
      return;
    }
    Alert.alert('Delete account?', 'This permanently deletes your account and its server-stored data.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete account', style: 'destructive', onPress: () => void performAccountDeletion() },
    ]);
  }

  const options: ThemePreference[] = ['system', 'light', 'dark'];
  const today = new Date().toISOString().slice(0, 10);
  const currentTravelData = profileTravelData?.ownerId === ownerId ? profileTravelData : null;
  const profileTrips = currentTravelData?.trips ?? null;
  const journalEntries = currentTravelData?.entries ?? null;
  const countriesVisited = profileTrips
    ? new Set(profileTrips.filter(trip => trip.endDate < today).flatMap(trip => trip.countryCodes)).size
    : null;
  const plannedTrips = profileTrips?.filter(trip => trip.endDate >= today).length ?? null;
  const savedDestinations = favourites.loading ? null : favourites.items.length;
  const travelMemories = journalEntries?.length ?? null;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.isDesktop ? 1040 : layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[16], paddingBottom: 128 }}>
      <BrandHeader compact />
      <View style={{ height: layout.isDesktop ? 225 : 195, borderRadius: radii[24], overflow: 'hidden', backgroundColor: colors.elevated }}>
        <Image source={coverPhotoUri ? { uri: coverPhotoUri } : require('../../../assets/welcome-switzerland.jpg')} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} />
        <LinearGradient colors={['rgba(7,12,10,0.52)', 'rgba(7,12,10,0.08)', 'rgba(7,12,10,0.84)']} locations={[0, 0.46, 1]} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
        <View style={{ flex: 1, justifyContent: 'space-between', padding: spacing[16] }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Change cover photo" onPress={() => void pickProfileImage('cover')} style={{ minHeight: 40, alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: spacing[8], borderRadius: radii.pill, backgroundColor: 'rgba(7,12,10,0.72)', paddingHorizontal: spacing[12] }}>
            <Feather name="image" size={15} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>Change cover</Text>
          </Pressable>
          <View>
            <Text style={{ color: '#D4FA75', fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>YOUR TRAVEL STORY</Text>
            <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: 24, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.75)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 7 }}>The world, your way.</Text>
          </View>
        </View>
      </View>
      <View style={{ position: 'relative', marginTop: -38, paddingTop: 48, paddingHorizontal: spacing[16], paddingBottom: spacing[16], borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: spacing[8] }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" onPress={() => void pickProfileImage('profile')} style={{ position: 'absolute', top: -38, left: spacing[16], width: 82, height: 82, borderRadius: 41, borderWidth: 3, borderColor: colors.surface, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {profilePhotoUri ? (
            <Image source={{ uri: profilePhotoUri }} accessibilityLabel={`${auth.user?.fullName ?? 'Your'} profile photo`} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
          ) : <Feather name="user" size={32} color={colors.accent} />}
          <View style={{ position: 'absolute', right: 0, bottom: 0, width: 27, height: 27, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.surface }}>
            <Feather name="edit-2" size={12} color={colors.onAccent} />
          </View>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing[12] }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>YOUR PROFILE</Text>
            <Text numberOfLines={2} style={{ color: colors.text, fontFamily: typography.heading, fontSize: 22, fontWeight: '800' }}>{auth.user?.fullName ?? 'Explorer'}</Text>
            <Text numberOfLines={1} style={{ color: colors.secondary, fontSize: 13 }}>{auth.user?.email ?? 'Signed-in traveller'}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={openProfileEditor} style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radii.pill, backgroundColor: colors.accentSoft, paddingHorizontal: spacing[12] }}>
            <Feather name="edit-2" size={14} color={colors.accent} />
            <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 12 }}>Edit profile</Text>
          </Pressable>
        </View>
        {profileMediaError ? <Text accessibilityRole="alert" style={{ color: colors.error, fontSize: 12 }}>{profileMediaError}</Text> : null}
      </View>
      <Modal visible={editingProfile} transparent animationType="fade" onRequestClose={() => setEditingProfile(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
          <View style={{ flex: 1, justifyContent: 'center', padding: layout.gutter, backgroundColor: 'rgba(3,23,34,0.78)' }}>
            <GlassCard style={{ width: '100%', maxWidth: 440, alignSelf: 'center', padding: spacing[20], gap: spacing[16] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[12] }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 21, fontWeight: '800' }}>Edit profile</Text>
                  <Text style={{ color: colors.secondary, fontSize: 12, marginTop: 4 }}>Update the name shown in TerraQuest.</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Close profile editor" onPress={() => setEditingProfile(false)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Feather name="x" size={20} color={colors.secondary} />
                </Pressable>
              </View>
              <TextInput value={profileName} onChangeText={setProfileName} accessibilityLabel="Full name" placeholder="Full name" placeholderTextColor={colors.secondary} style={{ minHeight: 48, borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.text, paddingHorizontal: spacing[16] }} />
              {accountError ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{accountError}</Text> : null}
              <View style={{ flexDirection: 'row', gap: spacing[8] }}>
                <AppButton label={accountBusy ? 'Saving…' : 'Save name'} onPress={() => void saveProfile()} disabled={accountBusy || !auth.user} style={{ flex: 1 }} />
                <AppButton label="Cancel" tone="surface" onPress={() => { setProfileName(auth.user?.fullName ?? ''); setAccountError(null); setEditingProfile(false); }} disabled={accountBusy} style={{ flex: 1 }} />
              </View>
            </GlassCard>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <View style={{ gap: spacing[8] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 19, fontWeight: '800' }}>Your travel dashboard</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[8] }}>
          {[
            { label: 'Countries visited', value: countriesVisited, icon: 'globe' as const },
            { label: 'Saved destinations', value: savedDestinations, icon: 'heart' as const },
            { label: 'Planned trips', value: plannedTrips, icon: 'map' as const },
            { label: 'Travel memories', value: travelMemories, icon: 'book-open' as const },
          ].map(item => (
            <View key={item.label} style={{ flexBasis: '47%', flexGrow: 1, minWidth: 0, minHeight: 84, borderRadius: radii[16], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: spacing[12], gap: 5 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Feather name={item.icon} size={14} color={colors.accent} />
                <Text numberOfLines={2} style={{ flex: 1, color: colors.secondary, fontSize: 11 }}>{item.label}</Text>
              </View>
              <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 24, fontWeight: '800' }}>{item.value ?? '—'}</Text>
            </View>
          ))}
        </View>
        {profileDataError?.ownerId === ownerId ? <Text accessibilityRole="alert" style={{ color: colors.offline, fontSize: 12 }}>{profileDataError.message}</Text> : null}
      </View>
      <ProfileAccordion title="My Journey" subtitle="Your passport, saved places and trip plans" icon="compass" expanded={expandedSections.journey} onPress={() => toggleSection('journey')}>
        <ProfileLinkRow title="Digital passport" detail="Visited countries and travel memories" icon="book-open" onPress={() => navigation.navigate('DigitalPassport')} />
        <ProfileLinkRow title="Travel journal" detail={`${travelMemories ?? '…'} saved memories`} icon="edit-3" onPress={() => navigation.navigate('DigitalPassport')} />
        <ProfileLinkRow title="Favourites" detail={`${savedDestinations ?? '…'} saved destinations`} icon="heart" onPress={() => navigation.navigate('Favourites')} />
        <ProfileLinkRow title="Collections" detail={`${collections.items.length} travel collections`} icon="folder" onPress={() => setCollectionsManagerOpen(value => !value)} />
        {collectionsManagerOpen ? (
          <View style={{ gap: spacing[8], padding: spacing[12], borderRadius: radii[14], backgroundColor: colors.background }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput value={collectionName} onChangeText={setCollectionName} placeholder="Name a collection" placeholderTextColor={colors.secondary} onSubmitEditing={addCollection} style={{ flex: 1, minHeight: 48, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: spacing[12] }} />
              <AppButton label={creatingCollection ? 'Creating…' : 'Create'} onPress={addCollection} disabled={collections.loading || creatingCollection} style={{ minWidth: 82 }} />
            </View>
            {collections.error ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{collections.error}</Text> : null}
            {collections.syncError ? <Text accessibilityRole="alert" style={{ color: colors.offline }}>{collections.syncError}</Text> : null}
            {collections.items.length === 0 ? <Text style={{ color: colors.secondary, fontSize: 12 }}>Create a collection, then save countries from their detail pages.</Text> : collections.items.map(collection => (
              <View key={collection.id} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing[8], borderRadius: radii[12], backgroundColor: colors.surface, paddingHorizontal: spacing[8] }}>
                <View style={{ flex: 1 }}>
                  {renamingCollectionId === collection.id ? (
                    <TextInput accessibilityLabel={`Rename ${collection.name}`} value={renamedCollectionName} onChangeText={setRenamedCollectionName} onSubmitEditing={() => saveCollectionRename(collection.id)} placeholder="Collection name" placeholderTextColor={colors.secondary} style={{ minHeight: 40, color: colors.text, borderBottomWidth: 1, borderBottomColor: colors.accent }} />
                  ) : <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700' }}>{collection.name}</Text>}
                  <Text style={{ color: colors.secondary, fontSize: 11 }}>{collection.countryCodes.length} destinations</Text>
                </View>
                {renamingCollectionId === collection.id ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Save ${collection.name} name`} onPress={() => saveCollectionRename(collection.id)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Feather name="check" size={18} color={colors.accent} /></Pressable>
                ) : (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Rename ${collection.name}`} onPress={() => startCollectionRename(collection.id, collection.name)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Feather name="edit-2" size={16} color={colors.accent} /></Pressable>
                )}
                <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${collection.name}`} onPress={() => void dispatch(removeCollection(collection.id))} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Feather name="trash-2" size={16} color={colors.error} /></Pressable>
              </View>
            ))}
          </View>
        ) : null}
        <ProfileLinkRow title="Trip planner" detail={`${plannedTrips ?? '…'} upcoming trips`} icon="map" onPress={() => navigation.navigate('TripPlanner')} />
      </ProfileAccordion>
      <ProfileAccordion title="Travel Essentials" subtitle="Helpful tools for the road" icon="briefcase" expanded={expandedSections.essentials} onPress={() => toggleSection('essentials')}>
        <ProfileLinkRow title="Travel wallet" detail="Budgets and trip expenses" icon="credit-card" onPress={() => navigation.navigate('TravelWallet')} />
        <ProfileLinkRow title="Translator" detail="Translate words and useful phrases" icon="message-circle" onPress={() => navigation.navigate('Translator')} />
        <ProfileLinkRow title="Travel Guardian" detail="Emergency contacts and safety information" icon="shield" onPress={() => navigation.navigate('TravelGuardian')} />
        <ProfileLinkRow title="Offline destination packs" detail="Keep trip essentials available offline" icon="download" onPress={() => navigation.navigate('OfflinePacks')} />
        <ProfileLinkRow title="Live Radar" detail="Discover nearby places and route options" icon="navigation" onPress={() => navigation.navigate('LiveRadar')} />
      </ProfileAccordion>
      <ProfileAccordion title="Preferences" subtitle="Appearance, notifications and privacy" icon="sliders" expanded={expandedSections.preferences} onPress={() => toggleSection('preferences')}>
      <View style={{ gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20 }}>Appearance</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {options.map(option => (
            <Pressable
              key={option}
              accessibilityRole="button"
              onPress={() => chooseTheme(option)}
              style={{ flex: 1, height: 44, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: storedTheme === option ? colors.accent : colors.border, backgroundColor: storedTheme === option ? colors.accent : colors.surface }}
            >
              <Text style={{ color: storedTheme === option ? colors.onAccent : colors.text, textTransform: 'capitalize' }}>{option}</Text>
            </Pressable>
          ))}
        </View>
        {themeSyncError?.ownerId === ownerId ? <Text accessibilityRole="alert" style={{ color: colors.offline }}>{themeSyncError.message}</Text> : null}
      </View>
      <View style={{ minHeight: 72, borderRadius: radii[16], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing[16], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[12] }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>Notification preferences</Text>
          <Text style={{ color: colors.secondary, fontSize: 12 }}>Save reminders and TerraQuest updates for this device.</Text>
        </View>
        <Switch
          accessibilityRole="switch"
          accessibilityLabel="Notification preferences"
          value={notificationsEnabled}
          onValueChange={chooseNotifications}
          trackColor={{ false: colors.border, true: colors.accent }}
          thumbColor={notificationsEnabled ? colors.onAccent : colors.secondary}
        />
      </View>
      <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, padding: spacing[16], gap: 8 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Offline storage</Text>
        <Text style={{ color: colors.secondary }}>Countries and favourites are stored locally.</Text>
        <Text style={{ color: colors.secondary, fontFamily: typography.mono, fontSize: 11 }}>
          Last sync: {countries.lastSyncedAt ?? 'Not synchronized'}
        </Text>
      </View>
      {auth.user ? (
        <View style={{ gap: spacing[12] }}>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20 }}>TerraReels privacy & interests</Text>
          <Text style={{ color: colors.secondary, lineHeight: 21 }}>
            Recommendations use your reel actions and the travel interests below. This data is private to your account.
          </Text>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: reelPreferences.personalizedRecommendations }}
            onPress={() => setReelPreferences(current => ({
              ...current,
              personalizedRecommendations: !current.personalizedRecommendations,
            }))}
            style={{ minHeight: 48, borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing[16], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Text style={{ color: colors.text, fontWeight: '700' }}>Personalized recommendations</Text>
            <Text style={{ color: reelPreferences.personalizedRecommendations ? colors.accent : colors.secondary }}>
              {reelPreferences.personalizedRecommendations ? 'On' : 'Off'}
            </Text>
          </Pressable>
          <TextInput value={countryInterests} onChangeText={setCountryInterests} placeholder="Countries or ISO alpha-3 codes, comma separated" placeholderTextColor={colors.secondary} style={{ minHeight: 48, borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: spacing[16] }} />
          <TextInput value={regionInterests} onChangeText={setRegionInterests} placeholder="Regions, comma separated" placeholderTextColor={colors.secondary} style={{ minHeight: 48, borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: spacing[16] }} />
          <TextInput value={categoryInterests} onChangeText={setCategoryInterests} placeholder="Travel interests, comma separated" placeholderTextColor={colors.secondary} style={{ minHeight: 48, borderRadius: radii[14], borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: spacing[16] }} />
          <AppButton label={reelSettingsBusy ? 'Updating…' : 'Save travel interests'} onPress={() => void saveTravelInterests()} disabled={reelSettingsBusy} />
          <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, padding: spacing[16], gap: spacing[12] }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>Saved reels · {savedReels.length}</Text>
            {savedReels.length ? savedReels.slice(0, 5).map(item => (
              <View key={item.providerId} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[12] }}>
                <Image source={{ uri: item.thumbnailUrl }} style={{ width: 52, height: 64, borderRadius: radii[8], backgroundColor: colors.elevated }} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700' }}>{item.countryName ?? item.category}</Text>
                  <Text numberOfLines={1} style={{ color: colors.secondary, fontSize: 12 }}>{item.creator} · Pixabay</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Remove saved reel" onPress={() => void removeSavedReel(item.providerId)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.error }}>Remove</Text>
                </Pressable>
              </View>
            )) : <Text style={{ color: colors.secondary }}>Reels you save appear here.</Text>}
          </View>
          <View style={{ borderRadius: radii[16], backgroundColor: colors.surface, padding: spacing[16], gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>Watch history · {watchHistoryCount} recent records</Text>
            <Text style={{ color: colors.secondary }}>History is private to your account and can be cleared at any time.</Text>
            {watchHistory.slice(0, 5).map(item => (
              <Text key={item.providerId} numberOfLines={1} style={{ color: colors.secondary }}>
                {item.countryName ?? item.category} · {new Date(item.lastWatchedAt).toLocaleDateString()}
              </Text>
            ))}
            <AppButton label="Clear watch history" tone="surface" onPress={() => void clearHistory()} disabled={reelSettingsBusy || watchHistoryCount === 0} />
          </View>
          <AppButton label="Reset recommendations" tone="surface" onPress={() => void resetRecommendations()} disabled={reelSettingsBusy} />
          <AppButton label="Clear cached country and media data" tone="surface" onPress={() => void clearLocalMediaMetadata()} disabled={reelSettingsBusy} />
          {reelSettingsError ? <Text accessibilityRole="alert" style={{ color: colors.offline }}>{reelSettingsError}</Text> : null}
          <Text style={{ color: colors.muted, fontSize: 12 }}>
            Pixabay video files are not retained for offline playback; only reel details and queued actions are saved locally.
          </Text>
        </View>
      ) : null}
      </ProfileAccordion>
      <ProfileAccordion title="Account" subtitle="Profile, security, backups and sign out" icon="user" expanded={expandedSections.account} onPress={() => toggleSection('account')}>
      <ProfileLinkRow title="Edit profile" detail="Update your display name" icon="user" onPress={openProfileEditor} />
      <View style={{ gap: spacing[8], padding: spacing[12], borderRadius: radii[14], backgroundColor: colors.background }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>Local backup</Text>
        <Text style={{ color: colors.secondary, fontSize: 12, lineHeight: 18 }}>Export or restore data stored on this device. Backups are not uploaded.</Text>
        <AppButton label="Export local JSON backup" tone="surface" onPress={() => void exportLocalBackup()} disabled={accountBusy} />
        <AppButton label="Import local JSON backup" tone="surface" onPress={() => void importLocalBackup()} disabled={accountBusy} />
      </View>
      <View style={{ gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20 }}>Change password</Text>
        <TextInput value={currentPassword} onChangeText={setCurrentPassword} placeholder="Current password" placeholderTextColor={colors.secondary} secureTextEntry style={{ height: 48, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: spacing[16] }} />
        <TextInput value={newPassword} onChangeText={setNewPassword} placeholder="New password" placeholderTextColor={colors.secondary} secureTextEntry style={{ height: 48, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: spacing[16] }} />
        <AppButton label="Update password" tone="surface" onPress={() => void changePassword()} disabled={accountBusy || !auth.user} />
      </View>
      <View style={{ gap: spacing[12] }}>
        <Text style={{ color: colors.error, fontFamily: typography.heading, fontSize: 20 }}>Delete account</Text>
        <TextInput value={deletePassword} onChangeText={setDeletePassword} placeholder="Confirm with your password" placeholderTextColor={colors.secondary} secureTextEntry style={{ height: 48, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: spacing[16] }} />
        <AppButton label="Permanently delete account" tone="surface" onPress={confirmAccountDeletion} disabled={accountBusy || !auth.user} />
      </View>
      {accountError ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{accountError}</Text> : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setLogoutError(null);
          void dispatch(logout()).unwrap().catch((error: unknown) => {
            setLogoutError(error instanceof Error ? error.message : 'Unable to clear the saved session');
          });
        }}
        style={{ height: 48, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.error, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={{ color: colors.error, fontWeight: '700' }}>Log out</Text>
      </Pressable>
      {logoutError ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{logoutError}</Text> : null}
      </ProfileAccordion>
    </ScrollView>
  );
}
