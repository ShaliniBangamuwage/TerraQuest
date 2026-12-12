import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import type { CompositeScreenProps } from '@react-navigation/native';
import { Alert, Image, Platform, Pressable, ScrollView, Share, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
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
import { BrandHeader, PixabayPhotoImage, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';

type ProfileProps = CompositeScreenProps<
  BottomTabScreenProps<AppTabParamList, 'Profile'>,
  NativeStackScreenProps<RootStackParamList>
>;

export function ProfileScreen({ navigation }: ProfileProps) {
  const dispatch = useAppDispatch();
  const auth = useAppSelector(state => state.auth);
  const favourites = useAppSelector(state => state.favourites.items);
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
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ width: '100%', maxWidth: layout.isDesktop ? 1040 : layout.contentMaxWidth, alignSelf: 'center', padding: layout.gutter, gap: spacing[24], paddingBottom: 128 }}>
      <BrandHeader compact />
      <View style={{ height: layout.isDesktop ? 190 : 150, borderRadius: radii[24], overflow: 'hidden', backgroundColor: colors.elevated }}>
        <PixabayPhotoImage query="travel journal landscape road" style={{ position: 'absolute', width: '100%', height: '100%' }} />
        <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(7,12,10,0.42)' }} />
        <View style={{ flex: 1, justifyContent: 'flex-end', padding: spacing[20] }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>THE FIELD JOURNAL</Text>
          <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: 25, fontWeight: '700' }}>Your world, collected.</Text>
        </View>
      </View>
      <ScreenIntro eyebrow="Expedition settings" title="Your profile" description="Personalize how TerraQuest travels with you." />
      <View style={{ borderRadius: radii[20], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[20], gap: spacing[12], flexDirection: 'row', alignItems: 'center' }}>
        {auth.user?.avatarUrl ? (
          <Image
            source={{ uri: auth.user.avatarUrl }}
            accessibilityLabel={`${auth.user.fullName}'s profile photo`}
            style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: colors.elevated }}
          />
        ) : null}
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 11 }}>TERRAQUEST MEMBER</Text>
          <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 24 }}>
            {auth.user?.fullName ?? 'Explorer'}
          </Text>
          <Text style={{ color: colors.secondary }}>{auth.user?.email ?? 'Signed-in traveller'}</Text>
        </View>
      </View>
      <View style={{ gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20 }}>Local backup</Text>
        <Text style={{ color: colors.secondary, fontSize: 12, lineHeight: 18 }}>
          Export or restore TerraQuest data stored on this device. This does not upload the backup or require a cloud account.
        </Text>
        <AppButton label="Export local JSON backup" tone="surface" onPress={() => void exportLocalBackup()} disabled={accountBusy} />
        <AppButton label="Import local JSON backup" tone="surface" onPress={() => void importLocalBackup()} disabled={accountBusy} />
      </View>
      <View style={{ gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20 }}>Account profile</Text>
        <TextInput value={profileName} onChangeText={setProfileName} placeholder="Full name" placeholderTextColor={colors.secondary} style={{ height: 48, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: spacing[16] }} />
        <AppButton label={accountBusy ? 'Saving…' : 'Save name'} onPress={() => void saveProfile()} disabled={accountBusy || !auth.user} />
      </View>
      <View style={{ flexDirection: 'row', gap: spacing[12] }}>
        <View style={{ flex: 1, borderRadius: radii[16], backgroundColor: colors.surface, padding: spacing[16] }}>
          <Text style={{ color: colors.accent, fontFamily: typography.heading, fontSize: 28 }}>{favourites.length}</Text>
          <Text style={{ color: colors.secondary }}>Saved countries</Text>
        </View>
        <View style={{ flex: 1, borderRadius: radii[16], backgroundColor: colors.surface, padding: spacing[16] }}>
          <Text style={{ color: colors.accent, fontFamily: typography.heading, fontSize: 28 }}>{countries.items.length}</Text>
          <Text style={{ color: colors.secondary }}>Cached countries</Text>
        </View>
      </View>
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
      <View style={{ gap: spacing[12] }}>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20 }}>Collections</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={collectionName}
            onChangeText={setCollectionName}
            placeholder="Name a collection"
            placeholderTextColor={colors.secondary}
            onSubmitEditing={addCollection}
            style={{ flex: 1, height: 48, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, paddingHorizontal: spacing[16] }}
          />
          <AppButton
            label={collections.loading ? 'Loading…' : creatingCollection ? 'Creating…' : 'Create'}
            onPress={addCollection}
            disabled={collections.loading || creatingCollection}
            style={{ minWidth: 88 }}
          />
        </View>
        {collections.error ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{collections.error}</Text> : null}
        {collections.syncError ? <Text accessibilityRole="alert" style={{ color: colors.offline }}>{collections.syncError}</Text> : null}
        {collections.items.length === 0 ? (
          <Text style={{ color: colors.secondary }}>Create a collection, then save countries from their detail pages.</Text>
        ) : collections.items.map(collection => (
          <View key={collection.id} style={{ minHeight: 60, borderRadius: radii[12], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing[16], flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing[12] }}>
            <View style={{ flex: 1 }}>
              {renamingCollectionId === collection.id ? (
                <TextInput
                  accessibilityLabel={`Rename ${collection.name}`}
                  value={renamedCollectionName}
                  onChangeText={setRenamedCollectionName}
                  onSubmitEditing={() => saveCollectionRename(collection.id)}
                  placeholder="Collection name"
                  placeholderTextColor={colors.secondary}
                  style={{ minHeight: 40, color: colors.text, borderBottomWidth: 1, borderBottomColor: colors.accent }}
                />
              ) : <Text style={{ color: colors.text, fontWeight: '700' }}>{collection.name}</Text>}
              <Text style={{ color: colors.secondary, fontSize: 12 }}>{collection.countryCodes.length} destinations</Text>
            </View>
            {renamingCollectionId === collection.id ? (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel={`Save ${collection.name} name`} onPress={() => saveCollectionRename(collection.id)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.accent }}>Save</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Cancel collection rename" onPress={() => setRenamingCollectionId(null)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.secondary }}>Cancel</Text>
                </Pressable>
              </>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={`Rename ${collection.name}`} onPress={() => startCollectionRename(collection.id, collection.name)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.accent }}>Rename</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${collection.name}`} onPress={() => void dispatch(removeCollection(collection.id))} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.error }}>Delete</Text>
            </Pressable>
          </View>
        ))}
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
    </ScrollView>
  );
}
