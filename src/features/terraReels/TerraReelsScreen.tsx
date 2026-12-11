import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import * as Network from 'expo-network';
import { useIsFocused } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import type { AppTabParamList, RootStackParamList } from '../../navigation/types';
import { useAppSelector } from '../../app/hooks';
import {
  createReelIdempotencyKey,
  fetchPersonalizedReels,
  recordOrQueueReelEvents,
  syncQueuedReelEvents,
  refreshPersonalizedReels,
  type PersonalizedReel,
  type ReelEvent,
} from '../../services/api/reels';
import { searchLicensedSoundtracks, type LicensedSoundtrack } from '../../services/api/licensedAudio';
import { getPixabayReelSource, getPixabayReels, type PixabayReel } from '../../services/api/pixabayMedia';
import { takeUnseenReels } from './reelFeedUtils';
import { useTheme } from '../../theme/ThemeProvider';
import { useTerraMindAssistant } from '../terraMind/TerraMindAssistantContext';
import { BrandHeader } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Props = CompositeScreenProps<
  BottomTabScreenProps<AppTabParamList, 'TerraReels'>,
  NativeStackScreenProps<RootStackParamList>
>;
type StoredActions = { liked: string[]; saved: string[] };
type PlaybackUpdate = { progress: number; watchedMs: number };

const ACTION_PREFIX = 'terraquest.reels.actions.v2.';
const FEED_PREFIX = 'terraquest.reels.feed-cache.v1.';
const DISCOVERY_QUERIES = [
  'island waterfall',
  'mountain landscape',
  'beach coast',
  'waterfall nature',
  'city architecture',
  'forest landscape',
  'national park wildlife',
  'desert landscape travel',
];

function asFallbackReel(item: PixabayReel): PersonalizedReel {
  return {
    id: `pixabay-${item.id}`,
    providerId: `pixabay-${item.id}`,
    videoUrl: item.videoUrl,
    thumbnailUrl: item.thumbnailUrl,
    sourceUrl: item.sourceUrl,
    creator: item.creator,
    tags: item.tags,
    countryCode: null,
    countryName: null,
    region: null,
    category: item.tags[0] ?? 'travel',
    durationSeconds: item.duration,
    width: item.width,
    height: item.height,
    discoveredAt: new Date().toISOString(),
    isClientFallback: true,
  };
}

function getPixabayId(providerId: string): string | null {
  const id = providerId.startsWith('pixabay-') ? providerId.slice('pixabay-'.length) : providerId;
  return /^\d+$/.test(id) ? id : null;
}

function ReelVideo({
  reel,
  muted,
  paused,
  active,
  preloadOnly = false,
  weakNetwork = false,
  onPlayback,
  onWatchProgress,
  onComplete,
  onReplay,
  onLoadingChange,
  onPlaybackError,
}: {
  reel: PersonalizedReel;
  muted: boolean;
  paused: boolean;
  active: boolean;
  preloadOnly?: boolean;
  weakNetwork?: boolean;
  onPlayback: (value: PlaybackUpdate) => void;
  onWatchProgress: (watchedMs: number, percentage: number) => void;
  onComplete: (watchedMs: number, percentage: number) => void;
  onReplay: () => void;
  onLoadingChange: (loading: boolean) => void;
  onPlaybackError: () => void;
}) {
  const player = useVideoPlayer(reel.videoUrl, videoPlayer => {
    videoPlayer.loop = true;
    videoPlayer.muted = preloadOnly || muted;
    videoPlayer.bufferOptions = {
      preferredForwardBufferDuration: preloadOnly ? 2 : weakNetwork ? 15 : 8,
      minBufferForPlayback: preloadOnly ? 1 : weakNetwork ? 5 : 2,
      waitsToMinimizeStalling: true,
    };
    if (active && !paused) videoPlayer.play();
    else videoPlayer.pause();
  });
  const callbacks = useRef({
    onPlayback,
    onWatchProgress,
    onComplete,
    onReplay,
    onLoadingChange,
    onPlaybackError,
  });

  useEffect(() => {
    callbacks.current = {
      onPlayback,
      onWatchProgress,
      onComplete,
      onReplay,
      onLoadingChange,
      onPlaybackError,
    };
  }, [onComplete, onLoadingChange, onPlayback, onPlaybackError, onReplay, onWatchProgress]);

  useEffect(() => {
    // expo-video exposes mute as a mutable player property.
    // eslint-disable-next-line react-hooks/immutability
    player.muted = preloadOnly || muted;
  }, [muted, player, preloadOnly]);

  useEffect(() => {
    // expo-video exposes buffering policy as a mutable player property.
    // eslint-disable-next-line react-hooks/immutability
    player.bufferOptions = {
      preferredForwardBufferDuration: preloadOnly ? 2 : weakNetwork ? 15 : 8,
      minBufferForPlayback: preloadOnly ? 1 : weakNetwork ? 5 : 2,
      waitsToMinimizeStalling: true,
    };
  }, [player, preloadOnly, weakNetwork]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') player.pause();
      else if (active && !paused) player.play();
    });
    if (!active || paused || AppState.currentState !== 'active') player.pause();
    else player.play();
    return () => {
      subscription.remove();
      player.pause();
    };
  }, [active, player, paused]);

  useEffect(() => {
    let loadingTimeout: ReturnType<typeof setTimeout> | null = null;
    const subscription = player.addListener('statusChange', ({ status }) => {
      if (!active) return;
      callbacks.current.onLoadingChange(status === 'loading');
      if (status === 'loading' && !preloadOnly && !loadingTimeout) {
        loadingTimeout = setTimeout(() => {
          loadingTimeout = null;
          player.pause();
          callbacks.current.onPlaybackError();
        }, 30_000);
      } else if (status !== 'loading' && loadingTimeout) {
        clearTimeout(loadingTimeout);
        loadingTimeout = null;
      }
      if (status === 'error') callbacks.current.onPlaybackError();
    });
    return () => {
      subscription.remove();
      if (loadingTimeout) clearTimeout(loadingTimeout);
    };
  }, [active, player, preloadOnly]);

  useEffect(() => {
    if (!active) return;
    let previousTime = player.currentTime;
    let watchedMs = 0;
    let lastReportedMs = 0;
    let completed = false;
    const interval = setInterval(() => {
      const currentTime = player.currentTime;
      const duration = player.duration;
      if (player.playing && currentTime >= previousTime) {
        watchedMs += (currentTime - previousTime) * 1000;
      } else if (currentTime + 0.75 < previousTime) {
        callbacks.current.onReplay();
        completed = false;
      }
      previousTime = currentTime;
      const progress = duration > 0 ? Math.min(currentTime / duration, 1) : 0;
      callbacks.current.onPlayback({ progress, watchedMs });
      if (watchedMs - lastReportedMs >= 10_000) {
        lastReportedMs = watchedMs;
        callbacks.current.onWatchProgress(watchedMs, progress * 100);
      }
      if (!completed && progress >= 0.95) {
        completed = true;
        callbacks.current.onComplete(watchedMs, progress * 100);
      }
    }, 500);
    return () => clearInterval(interval);
  }, [active, player]);

  return (
    <VideoView
      player={player as NonNullable<React.ComponentProps<typeof VideoView>['player']>}
      pointerEvents="none"
      style={preloadOnly
        ? { position: 'absolute', top: 0, left: 0, width: 1, height: 1, opacity: 0 }
        : { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

function ReelSoundtrack({
  soundtrack,
  active,
  onPlaybackError,
}: {
  soundtrack: LicensedSoundtrack;
  active: boolean;
  onPlaybackError: () => void;
}) {
  const player = useAudioPlayer(soundtrack.previewUrl, { updateInterval: 500 });
  const status = useAudioPlayerStatus(player);
  const errorCallback = useRef(onPlaybackError);

  useEffect(() => { errorCallback.current = onPlaybackError; }, [onPlaybackError]);

  useEffect(() => {
    // expo-audio exposes loop and volume as mutable player properties.
    // eslint-disable-next-line react-hooks/immutability
    player.loop = true;
    // eslint-disable-next-line react-hooks/immutability
    player.volume = 0.45;
  }, [player]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && active) player.play();
      else player.pause();
    });
    if (active && AppState.currentState === 'active') player.play();
    else player.pause();
    return () => {
      subscription.remove();
      player.pause();
    };
  }, [active, player]);

  useEffect(() => {
    if (status.error) errorCallback.current();
  }, [status.error]);

  return null;
}

export function TerraReelsScreen({ navigation }: Props) {
  const userId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const { colors, spacing, radii, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const layout = getLayout(width);
  const focused = useIsFocused();
  const { openAssistant } = useTerraMindAssistant();
  const [reels, setReels] = useState<PersonalizedReel[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [soundtrackSelection, setSoundtrackSelection] = useState<{
    providerId: string;
    soundtrack: LicensedSoundtrack;
  } | null>(null);
  const [soundtrackMuted, setSoundtrackMuted] = useState(false);
  const [soundtrackModalVisible, setSoundtrackModalVisible] = useState(false);
  const [soundtrackResults, setSoundtrackResults] = useState<LicensedSoundtrack[]>([]);
  const [soundtrackLoading, setSoundtrackLoading] = useState(false);
  const [soundtrackError, setSoundtrackError] = useState<string | null>(null);
  const [playbackLoading, setPlaybackLoading] = useState(true);
  const [playbackErrorProviderId, setPlaybackErrorProviderId] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [networkType, setNetworkType] = useState<Network.NetworkStateType>(Network.NetworkStateType.UNKNOWN);
  const [lowerQualityAttempted, setLowerQualityAttempted] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [liked, setLiked] = useState<string[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [personalized, setPersonalized] = useState(true);
  const reel = reels[index];
  const nextReel = reels[index + 1];
  const soundtrack = soundtrackSelection?.providerId === reel?.providerId
    ? soundtrackSelection?.soundtrack ?? null
    : null;
  const playbackError = playbackErrorProviderId === reel?.providerId;
  const pixabayId = reel ? getPixabayId(reel.providerId) : null;
  const likedRef = useRef(liked);
  const savedRef = useRef(saved);
  const onlineRef = useRef(online);
  const networkTypeRef = useRef(networkType);
  const sessionIdRef = useRef<string | null>(null);
  const interactionKey = `${ACTION_PREFIX}${userId}`;
  const feedCacheKey = `${FEED_PREFIX}${userId}`;
  const pendingSingleTap = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastReportedWatch = useRef(0);
  const lastWheelAt = useRef(0);
  const currentReelRef = useRef<PersonalizedReel | undefined>(reel);
  const fallbackRotationRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const advanceAfterAppendRef = useRef(false);
  const reelsRef = useRef(reels);
  const seenProviderIdsRef = useRef(new Set<string>());
  const seenVideoUrlsRef = useRef(new Set<string>());

  useEffect(() => { likedRef.current = liked; }, [liked]);
  useEffect(() => { savedRef.current = saved; }, [saved]);
  useEffect(() => { onlineRef.current = online; }, [online]);
  useEffect(() => { currentReelRef.current = reel; }, [reel]);
  useEffect(() => { reelsRef.current = reels; }, [reels]);
  useEffect(() => {
    seenProviderIdsRef.current.clear();
    seenVideoUrlsRef.current.clear();
  }, [userId]);

  const navigateToReel = useCallback((nextIndex: number | ((current: number) => number)) => {
    setSoundtrackSelection(null);
    setPlaybackErrorProviderId(null);
    setPlaybackLoading(true);
    setProgress(0);
    setIndex(nextIndex);
  }, []);

  const makeEvent = useCallback((
    event: ReelEvent['event'],
    item: PersonalizedReel,
    extra: Partial<ReelEvent> = {},
  ): ReelEvent => {
    const feedSessionId = item.feedSessionId;
    return {
      idempotencyKey: createReelIdempotencyKey(),
      event,
      providerId: item.providerId,
      ...(item.countryCode ? { countryCode: item.countryCode } : {}),
      ...(item.countryName ? { countryName: item.countryName } : {}),
      ...(item.region ? { region: item.region } : {}),
      category: item.category,
      ...(feedSessionId ? { feedSessionId } : {}),
      ...extra,
    };
  }, []);

  const sendEvents = useCallback(async (events: ReelEvent[]) => {
    if (!events.length || !personalized) return;
    try {
      const result = await recordOrQueueReelEvents(userId, events, !onlineRef.current);
      if (result.connectionLost) {
        setSoundtrackSelection(null);
        setOnline(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Reel activity could not be synchronized.');
    }
  }, [personalized, userId]);

  const getFallbackFeed = useCallback(async () => {
    const start = fallbackRotationRef.current;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const rotation = start + attempt;
      const query = DISCOVERY_QUERIES[rotation % DISCOVERY_QUERIES.length];
      if (!query) continue;
      const page = Math.floor(rotation / DISCOVERY_QUERIES.length) + 1;
      const currentNetworkType = networkTypeRef.current;
      const quality = currentNetworkType === Network.NetworkStateType.CELLULAR
        ? 'low'
        : currentNetworkType === Network.NetworkStateType.WIFI || currentNetworkType === Network.NetworkStateType.ETHERNET
          ? 'high'
          : 'standard';
      const result = await getPixabayReels(query, 12, page, quality);
      if (result.length) {
        fallbackRotationRef.current = rotation + 1;
        return result.map(asFallbackReel);
      }
    }
    fallbackRotationRef.current = start + 3;
    throw new Error('Pixabay did not return any new travel reels.');
  }, []);

  const appendFeed = useCallback((items: PersonalizedReel[]) => {
    const unique = takeUnseenReels(items, seenProviderIdsRef.current, seenVideoUrlsRef.current);
    if (!unique.length) {
      advanceAfterAppendRef.current = false;
      return 0;
    }
    const activeWasLast = currentReelRef.current?.providerId ===
      reelsRef.current[reelsRef.current.length - 1]?.providerId;
    const next = [...reelsRef.current, ...unique];
    reelsRef.current = next;
    setReels(next);
    const shouldAdvance = advanceAfterAppendRef.current;
    advanceAfterAppendRef.current = false;
    if ((playbackError || shouldAdvance) && activeWasLast) {
      navigateToReel(current => current + 1);
    }
    void AsyncStorage.setItem(feedCacheKey, JSON.stringify(next))
      .catch(() => setError('Reel metadata could not be cached on this device.'));
    return unique.length;
  }, [feedCacheKey, navigateToReel, playbackError]);

  const loadFirstPage = useCallback(async (refresh = false) => {
    const activeProviderId = currentReelRef.current?.providerId;
    if (!refresh) {
      seenProviderIdsRef.current.clear();
      seenVideoUrlsRef.current.clear();
      reelsRef.current = [];
    }
    try {
      const response = refresh ? await refreshPersonalizedReels() : await fetchPersonalizedReels();
      const unique = takeUnseenReels(
        response.items,
        seenProviderIdsRef.current,
        seenVideoUrlsRef.current,
      );
      if (refresh && !unique.length) {
        setError('No new travel reels were found. Your current feed is unchanged.');
        return;
      }
      setPersonalized(true);
      setError(null);
      setPlaybackErrorProviderId(null);
      setSoundtrackSelection(null);
      sessionIdRef.current = response.sessionId;
      reelsRef.current = unique;
      setReels(unique);
      navigateToReel(Math.max(0, unique.findIndex(item => item.providerId === activeProviderId)));
      setCursor(response.nextCursor);
      setHasMore(response.hasMore);
      setProgress(0);
      void AsyncStorage.setItem(feedCacheKey, JSON.stringify(unique))
        .catch(() => setError('Reel metadata could not be cached on this device.'));
    } catch (cause) {
      const fallback = await getFallbackFeed();
      const unique = takeUnseenReels(
        fallback,
        seenProviderIdsRef.current,
        seenVideoUrlsRef.current,
      );
      if (refresh && !unique.length) {
        setError('Live reel discovery is unavailable and no unseen cached results were found.');
        return;
      }
      setPersonalized(false);
      sessionIdRef.current = null;
      setPlaybackErrorProviderId(null);
      setSoundtrackSelection(null);
      setError(cause instanceof Error
        ? `Personalized feed unavailable; showing live Pixabay discoveries. ${cause.message}`
        : 'Personalized feed unavailable; showing live Pixabay discoveries.');
      reelsRef.current = unique;
      setReels(unique);
      navigateToReel(Math.max(0, unique.findIndex(item => item.providerId === activeProviderId)));
      setCursor(null);
      setHasMore(unique.length > 0);
      setProgress(0);
      void AsyncStorage.setItem(feedCacheKey, JSON.stringify(unique))
        .catch(() => setError('Reel metadata could not be cached on this device.'));
    }
  }, [feedCacheKey, getFallbackFeed, navigateToReel]);

  const loadNextPage = useCallback(async () => {
    if (loadingMoreRef.current || loadingMore || !online) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      if (!personalized) {
        const fallback = await getFallbackFeed();
        const added = appendFeed(fallback);
        setHasMore(added > 0);
        if (!added) setError('No new live travel reels are available right now.');
        return;
      }
      if (!cursor) {
        advanceAfterAppendRef.current = false;
        setHasMore(false);
        return;
      }
      const response = await fetchPersonalizedReels(cursor);
      if (response.sessionId !== sessionIdRef.current) {
        sessionIdRef.current = response.sessionId;
      }
      appendFeed(response.items);
      setCursor(response.nextCursor);
      setHasMore(response.hasMore);
    } catch (cause) {
      advanceAfterAppendRef.current = false;
      setError(cause instanceof Error ? cause.message : 'More reels could not be loaded.');
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [appendFeed, cursor, getFallbackFeed, loadingMore, online, personalized]);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(interactionKey)
      .then(value => {
        if (!active || !value) return;
        const parsed: unknown = JSON.parse(value);
        if (typeof parsed === 'object' && parsed !== null && 'liked' in parsed && 'saved' in parsed &&
          Array.isArray(parsed.liked) && Array.isArray(parsed.saved)) {
          setLiked(parsed.liked.filter((item): item is string => typeof item === 'string'));
          setSaved(parsed.saved.filter((item): item is string => typeof item === 'string'));
        }
      })
      .catch(() => { if (active) setError('Saved reel actions could not be restored.'); });

    void Network.getNetworkStateAsync()
      .then(state => {
        if (active) {
          const type = state.type ?? Network.NetworkStateType.UNKNOWN;
          networkTypeRef.current = type;
          setNetworkType(type);
          setOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
        }
      })
      .catch(() => { if (active) setOnline(true); });

    void Promise.resolve().then(() => loadFirstPage())
      .catch(async cause => {
        let cachedText: string | null = null;
        try {
          cachedText = await AsyncStorage.getItem(feedCacheKey);
        } catch {
          if (active) setError('Offline reel information could not be read from this device.');
          return;
        }
        if (!active) return;
        if (cachedText) {
          try {
            const cached: unknown = JSON.parse(cachedText);
            if (Array.isArray(cached)) {
              const restored = takeUnseenReels(
                cached as PersonalizedReel[],
                seenProviderIdsRef.current,
                seenVideoUrlsRef.current,
              );
              reelsRef.current = restored;
              setReels(restored);
              setPersonalized(!cached.some(
                item => typeof item === 'object' && item !== null && 'isClientFallback' in item && item.isClientFallback === true,
              ));
              setOnline(false);
              return;
            }
          } catch {
            setError('Saved reel information is invalid and could not be restored.');
          }
        }
        setError(cause instanceof Error ? cause.message : 'Travel videos are temporarily unavailable.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [feedCacheKey, interactionKey, loadFirstPage]);

  useEffect(() => {
    const subscription = Network.addNetworkStateListener(state => {
      const wasOnline = onlineRef.current;
      const connected = Boolean(state.isConnected && state.isInternetReachable !== false);
      if (!connected) setSoundtrackSelection(null);
      const type = state.type ?? Network.NetworkStateType.UNKNOWN;
      networkTypeRef.current = type;
      setNetworkType(type);
      setOnline(connected);
      if (!wasOnline && connected) {
        void syncQueuedReelEvents(userId)
          .then(() => loadFirstPage(true))
          .catch(cause => setError(cause instanceof Error ? cause.message : 'Reconnection sync failed.'));
      }
    });
    return () => subscription.remove();
  }, [loadFirstPage, userId]);

  useEffect(() => {
    if (focused && online) {
      void syncQueuedReelEvents(userId)
        .catch(cause => setError(cause instanceof Error ? cause.message : 'Queued reel activity could not sync.'));
    }
  }, [focused, online, userId]);

  useEffect(() => {
    if (!online || !hasMore || loadingMore || !reels.length || index < reels.length - 2) return;
    const timer = setTimeout(() => { void loadNextPage(); }, 0);
    return () => clearTimeout(timer);
  }, [hasMore, index, loadNextPage, loadingMore, online, reels.length]);

  useEffect(() => {
    void AsyncStorage.setItem(interactionKey, JSON.stringify({ liked, saved } satisfies StoredActions))
      .catch(() => setError('Reel actions could not be saved on this device.'));
  }, [interactionKey, liked, saved]);

  useEffect(() => {
    if (!reel?.feedSessionId || !focused || !online) return;
    void Promise.resolve().then(() => sendEvents([makeEvent('IMPRESSION', reel)]));
  }, [focused, index, makeEvent, online, reel, sendEvents]);

  useEffect(() => {
    lastReportedWatch.current = 0;
  }, [index]);

  useEffect(() => () => {
    if (pendingSingleTap.current) clearTimeout(pendingSingleTap.current);
  }, []);

  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      Math.abs(gesture.dy) > 24 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onMoveShouldSetPanResponderCapture: (_event, gesture) =>
      Math.abs(gesture.dy) > 24 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dy < -45) {
        navigateToReel(current => Math.max(0, Math.min(current + 1, reels.length - 1)));
      }
      if (gesture.dy > 45) {
        navigateToReel(current => Math.max(current - 1, 0));
      }
    },
  }), [navigateToReel, reels.length]);

  const handleWheel = useCallback((event: { deltaY: number }) => {
    if (Math.abs(event.deltaY) < 20) return;
    const now = Date.now();
    if (now - lastWheelAt.current < 450) return;
    lastWheelAt.current = now;
    navigateToReel(current => Math.max(0, Math.min(current + (event.deltaY > 0 ? 1 : -1), reels.length - 1)));
  }, [navigateToReel, reels.length]);

  const wheelHandlers = Platform.OS === 'web' ? { onWheel: handleWheel } : {};

  function persistActions(nextLiked: string[], nextSaved: string[]) {
    void AsyncStorage.setItem(interactionKey, JSON.stringify({ liked: nextLiked, saved: nextSaved }))
      .catch(() => setError('Reel actions could not be saved on this device.'));
  }

  function toggleLike(item: PersonalizedReel) {
    const id = item.providerId;
    const isLiked = likedRef.current.includes(id);
    const nextLiked = isLiked ? likedRef.current.filter(value => value !== id) : [...likedRef.current, id];
    likedRef.current = nextLiked;
    setLiked(nextLiked);
    persistActions(nextLiked, savedRef.current);
    void sendEvents([makeEvent(isLiked ? 'UNLIKE' : 'LIKE', item)]);
  }

  function toggleSave(item: PersonalizedReel) {
    const id = item.providerId;
    const isSaved = savedRef.current.includes(id);
    const nextSaved = isSaved ? savedRef.current.filter(value => value !== id) : [...savedRef.current, id];
    savedRef.current = nextSaved;
    setSaved(nextSaved);
    persistActions(likedRef.current, nextSaved);
    void sendEvents([makeEvent(isSaved ? 'UNSAVE' : 'SAVE', item)]);
  }

  function handlePlayback(update: PlaybackUpdate, item: PersonalizedReel) {
    if (currentReelRef.current?.providerId === item.providerId) {
      setProgress(update.progress);
    }
  }

  async function shareReel(item: PersonalizedReel) {
    try {
      await Share.share({ message: `Travel video by ${item.creator} on Pixabay: ${item.sourceUrl}` });
      void sendEvents([makeEvent('SHARE', item)]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This video could not be shared.');
    }
  }

  async function retryAtLowerQuality(item: PersonalizedReel) {
    if (!online || lowerQualityAttempted.includes(item.providerId)) return;
    const id = getPixabayId(item.providerId);
    if (!id) return;
    setLowerQualityAttempted(current => [...current, item.providerId]);
    setPlaybackErrorProviderId(null);
    setPlaybackLoading(true);
    try {
      const source = await getPixabayReelSource(id, 'low');
      if (source.videoUrl === item.videoUrl) {
        throw new Error('A lower-bandwidth video rendition is not available for this reel.');
      }
      setReels(current => current.map(candidate => candidate.providerId === item.providerId
        ? { ...candidate, videoUrl: source.videoUrl, width: source.width, height: source.height }
        : candidate));
    } catch (cause) {
      setPlaybackLoading(false);
      setPlaybackErrorProviderId(item.providerId);
      setError(cause instanceof Error ? cause.message : 'The lower-bandwidth video could not be loaded.');
    }
  }

  function handleTap() {
    if (pendingSingleTap.current) {
      clearTimeout(pendingSingleTap.current);
      pendingSingleTap.current = null;
      if (reel) toggleLike(reel);
      return;
    }
    pendingSingleTap.current = setTimeout(() => {
      pendingSingleTap.current = null;
      setPaused(value => !value);
    }, 240);
  }

  function askTerraMind(item: PersonalizedReel) {
    const context = `Travel reel from Pixabay. Country: ${item.countryName ?? 'not identified'}. Category: ${item.category}. Tags: ${item.tags.join(', ')}.`;
    openAssistant(context);
  }

  function openCountry(item: PersonalizedReel) {
    if (!item.countryCode) {
      navigation.navigate('CountryExplorer');
      return;
    }
    void sendEvents([makeEvent('COUNTRY_DETAIL', item)]);
    navigation.navigate('CountryDetails', { countryCode: item.countryCode });
  }

  async function refreshFeed() {
    if (!online || refreshing) return;
    setRefreshing(true);
    setError(null);
    try {
      if (!personalized) {
        const fallback = await getFallbackFeed();
        const added = appendFeed(fallback);
        setHasMore(added > 0);
        if (!added) setError('No new live travel reels are available right now.');
        return;
      }
      const currentId = currentReelRef.current?.providerId;
      const response = await refreshPersonalizedReels();
      const unique = takeUnseenReels(
        response.items,
        seenProviderIdsRef.current,
        seenVideoUrlsRef.current,
      );
      if (!unique.length) {
        setError('No new travel reels were found. Your current feed is unchanged.');
        return;
      }
      sessionIdRef.current = response.sessionId;
      setPlaybackErrorProviderId(null);
      setSoundtrackSelection(null);
      reelsRef.current = unique;
      setReels(unique);
      navigateToReel(Math.max(0, unique.findIndex(item => item.providerId === currentId)));
      setCursor(response.nextCursor);
      setHasMore(response.hasMore);
      setProgress(0);
      void AsyncStorage.setItem(feedCacheKey, JSON.stringify(unique))
        .catch(() => setError('Reel metadata could not be cached on this device.'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The travel feed could not be refreshed.');
    } finally {
      setRefreshing(false);
    }
  }

  async function openSoundtrackPicker(item: PersonalizedReel) {
    setSoundtrackModalVisible(true);
    setSoundtrackResults([]);
    setSoundtrackError(null);
    if (!online) {
      setSoundtrackError('Connect to the internet to search licensed soundtracks.');
      return;
    }

    setSoundtrackLoading(true);
    try {
      const query = [
        item.countryName,
        item.category,
        ...item.tags.slice(0, 3),
        'ambient',
      ].filter(Boolean).join(' ').slice(0, 100);
      const results = await searchLicensedSoundtracks(query);
      setSoundtrackResults(results);
      if (!results.length) setSoundtrackError('No CC0-licensed sounds matched this reel.');
    } catch {
      setSoundtrackError('Licensed sound search is unavailable. Check the server setup or try again later.');
    } finally {
      setSoundtrackLoading(false);
    }
  }

  const reelHeight = Math.min(height - (layout.isDesktop ? 48 : 112), layout.isDesktop ? 760 : height - 96);
  const actionSize = reelHeight < 500 ? 40 : 46;
  const actionGap = reelHeight < 500 ? 8 : 12;
  const actionButtonBase = {
    width: actionSize,
    height: actionSize,
    borderRadius: radii.pill,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };
  const isLiked = reel ? liked.includes(reel.providerId) : false;
  const isSaved = reel ? saved.includes(reel.providerId) : false;

  return (
    <View style={{ flex: 1, display: focused ? 'flex' : 'none', backgroundColor: colors.background, alignItems: 'center', padding: layout.gutter }}>
      <View style={{ width: '100%', maxWidth: layout.isDesktop ? 1060 : undefined, gap: spacing[12], flex: 1 }}>
        <BrandHeader compact />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>THE WORLD, IN MOTION</Text>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 24, fontWeight: '700' }}>TerraReels</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[12] }}>
            {!online ? (
              <Text style={{ color: colors.offline, fontFamily: typography.mono, fontSize: 10 }}>OFFLINE · MEDIA UNAVAILABLE</Text>
            ) : !personalized ? (
              <Text style={{ color: colors.offline, fontFamily: typography.mono, fontSize: 10 }}>LIVE DISCOVERY · PIXABAY</Text>
            ) : null}
            <Text style={{ color: colors.secondary, fontFamily: typography.mono, fontSize: 10 }}>
              {reels.length ? `${index + 1} / ${reels.length}${hasMore ? '+' : ''}` : personalized ? 'LIVE · PERSONALIZED' : 'LIVE · PIXABAY'}
            </Text>
            {online ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Refresh reels" onPress={() => void refreshFeed()} style={{ width: 40, height: 40, borderRadius: radii[14], backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="refresh-cw" size={16} color={colors.accent} />
              </Pressable>
            ) : null}
          </View>
        </View>
        <View
          {...panResponder.panHandlers}
          {...wheelHandlers}
          style={{ flex: 1, maxHeight: reelHeight, minHeight: 300, alignSelf: 'center', width: '100%', maxWidth: 500, borderRadius: radii[24], backgroundColor: colors.elevated, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}
        >
          {reel ? (
            <>
              {online && focused ? (
                <ReelVideo
                  key={`${reel.providerId}:${reel.videoUrl}`}
                  reel={reel}
                  muted={muted || Boolean(soundtrack)}
                  paused={paused || !focused}
                  active={focused}
                  weakNetwork={networkType !== Network.NetworkStateType.WIFI && networkType !== Network.NetworkStateType.ETHERNET}
                  onPlayback={update => handlePlayback(update, reel)}
                  onLoadingChange={setPlaybackLoading}
                  onPlaybackError={() => {
                    setPlaybackLoading(false);
                    setPlaybackErrorProviderId(reel.providerId);
                  }}
                  onWatchProgress={(watchedMs, completionPercentage) => {
                    if (watchedMs < lastReportedWatch.current + 10_000) return;
                    const delta = Math.min(Math.round(watchedMs - lastReportedWatch.current), 120_000);
                    lastReportedWatch.current = watchedMs;
                    void sendEvents([makeEvent('WATCH_PROGRESS', reel, {
                      watchDurationMs: delta,
                      completionPercentage,
                    })]);
                  }}
                  onComplete={(watchedMs, completionPercentage) => {
                    if (completionPercentage >= 95) {
                      const watchedDeltaMs = Math.max(0, Math.round(watchedMs - lastReportedWatch.current));
                      lastReportedWatch.current = watchedMs;
                      void sendEvents([makeEvent('WATCH_COMPLETE', reel, {
                        watchDurationMs: Math.min(watchedDeltaMs, 120_000),
                        completionPercentage,
                      })]);
                    }
                  }}
                  onReplay={() => void sendEvents([makeEvent('REPLAY', reel)])}
                />
              ) : null}
              {online && focused && nextReel &&
              (networkType === Network.NetworkStateType.WIFI || networkType === Network.NetworkStateType.ETHERNET) ? (
                <ReelVideo
                  key={nextReel.providerId}
                  reel={nextReel}
                  muted
                  paused
                  active={false}
                  preloadOnly
                  weakNetwork={false}
                  onPlayback={() => undefined}
                  onLoadingChange={() => undefined}
                  onPlaybackError={() => undefined}
                  onWatchProgress={() => undefined}
                  onComplete={() => undefined}
                  onReplay={() => undefined}
                />
              ) : null}
              {soundtrack && online && focused ? (
                <ReelSoundtrack
                  soundtrack={soundtrack}
                  active={!paused && !soundtrackMuted}
                  onPlaybackError={() => setError('This licensed soundtrack could not be played on this connection.')}
                />
              ) : null}
              {!online ? (
                <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', padding: spacing[24], gap: spacing[12] }}>
                  <Feather name="wifi-off" size={28} color={colors.accent} />
                  <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18, textAlign: 'center' }}>You are offline</Text>
                  <Text style={{ color: colors.secondary, textAlign: 'center', lineHeight: 21 }}>
                    Reel details are saved on this device, but video files are not cached for offline playback.
                  </Text>
                </View>
              ) : null}
              {online ? (
                <Pressable accessibilityRole="button" accessibilityLabel={paused ? 'Resume video' : 'Pause video'} onPress={handleTap} style={{ position: 'absolute', top: Math.max(56, insets.top + 44), right: 56, bottom: Math.max(126, insets.bottom + 96), left: 0 }} />
              ) : null}
              {online && playbackLoading && !playbackError ? (
                <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' }}>
                  <ActivityIndicator size="large" color={colors.accent} />
                </View>
              ) : null}
              {online && playbackError ? (
                <View style={{ position: 'absolute', top: 0, right: 64, bottom: 0, left: 12, alignItems: 'center', justifyContent: 'center', gap: spacing[12] }}>
                  <Text style={{ color: '#FFFFFF', textAlign: 'center' }}>This reel is unavailable on the current connection.</Text>
                  {pixabayId && !lowerQualityAttempted.includes(reel.providerId) ? (
                    <Pressable accessibilityRole="button" onPress={() => void retryAtLowerQuality(reel)} style={{ minHeight: 44, paddingHorizontal: spacing[16], borderRadius: radii[14], backgroundColor: colors.accent, justifyContent: 'center' }}>
                      <Text style={{ color: colors.onAccent, fontWeight: '700' }}>Retry with lower bandwidth</Text>
                    </Pressable>
                  ) : null}
                  <Pressable accessibilityRole="button" onPress={() => {
                    if (index < reels.length - 1) navigateToReel(index + 1);
                    else if (hasMore) void loadNextPage();
                    else void refreshFeed();
                  }} style={{ minHeight: 44, paddingHorizontal: spacing[16], borderRadius: radii[14], backgroundColor: colors.accent, justifyContent: 'center' }}>
                    <Text style={{ color: colors.onAccent, fontWeight: '700' }}>{index < reels.length - 1 ? 'Skip video' : 'Find another reel'}</Text>
                  </Pressable>
                </View>
              ) : null}
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(5,9,7,0.12)' }} />
              <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.24)' }}>
                <View style={{ width: `${Math.min(progress * 100, 100)}%`, height: '100%', backgroundColor: colors.accent }} />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={soundtrack
                  ? soundtrackMuted ? 'Unmute licensed soundtrack' : 'Mute licensed soundtrack'
                  : muted ? 'Unmute video and enable sound' : 'Mute video'}
                onPress={() => {
                  if (soundtrack) setSoundtrackMuted(value => !value);
                  else setMuted(value => !value);
                }}
                style={{ position: 'absolute', top: Math.max(14, insets.top + 8), right: 14, minWidth: 44, minHeight: 44, paddingHorizontal: spacing[8], borderRadius: radii[14], backgroundColor: 'rgba(7,12,10,0.78)', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing[8] }}
              >
                <Feather name={(soundtrack ? soundtrackMuted : muted) ? 'volume-x' : 'volume-2'} size={18} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{(soundtrack ? soundtrackMuted : muted) ? 'Sound off · tap' : 'Sound on'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={soundtrack ? 'Change or remove licensed soundtrack' : 'Choose a licensed soundtrack'} onPress={() => void openSoundtrackPicker(reel)} style={{ position: 'absolute', top: Math.max(14, insets.top + 8), right: 132, width: 44, height: 44, borderRadius: radii[14], backgroundColor: soundtrack ? colors.accent : 'rgba(7,12,10,0.78)', alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="music" size={19} color={soundtrack ? colors.onAccent : '#FFFFFF'} />
              </Pressable>
              <View style={{ position: 'absolute', right: 12, bottom: Math.max(92, insets.bottom + 64), alignItems: 'center', gap: actionGap }}>
                <Pressable accessibilityRole="button" accessibilityLabel={isLiked ? 'Unlike reel' : 'Like reel'} onPress={() => toggleLike(reel)} style={[actionButtonBase, { backgroundColor: 'rgba(7,12,10,0.72)' }]}>
                  <Feather name="heart" size={20} color={isLiked ? colors.accent : '#FFFFFF'} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={isSaved ? 'Unsave reel' : 'Save reel'} onPress={() => toggleSave(reel)} style={[actionButtonBase, { backgroundColor: 'rgba(7,12,10,0.72)' }]}>
                  <Feather name="bookmark" size={19} color={isSaved ? colors.accent : '#FFFFFF'} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Ask TerraMind about this reel" onPress={() => askTerraMind(reel)} style={[actionButtonBase, { backgroundColor: colors.accent }]}>
                  <Feather name="zap" size={20} color={colors.onAccent} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={reel.countryCode ? `Explore ${reel.countryName ?? 'this country'}` : 'Explore travel destinations'} onPress={() => openCountry(reel)} style={[actionButtonBase, { backgroundColor: 'rgba(7,12,10,0.72)' }]}>
                  <Feather name="map" size={19} color="#FFFFFF" />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Not interested in this reel" onPress={() => {
                  void sendEvents([makeEvent('NOT_INTERESTED', reel)]);
                  if (index < reels.length - 1) navigateToReel(index + 1);
                  else if (hasMore) {
                    advanceAfterAppendRef.current = true;
                    void loadNextPage();
                  } else {
                    void refreshFeed();
                  }
                }} style={[actionButtonBase, { backgroundColor: 'rgba(7,12,10,0.72)' }]}>
                  <Feather name="x" size={19} color="#FFFFFF" />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Share reel" onPress={() => void shareReel(reel)} style={[actionButtonBase, { backgroundColor: 'rgba(7,12,10,0.72)' }]}>
                  <Feather name="share-2" size={19} color="#FFFFFF" />
                </Pressable>
              </View>
              <View style={{ position: 'absolute', left: 16, right: 76, bottom: Math.max(16, insets.bottom + 12), gap: 7 }}>
                <Text numberOfLines={2} style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: 17, fontWeight: '700' }}>
                  {(reel.countryName ?? reel.tags.slice(0, 3).join(' · ')) || 'A moment from the world'}
                </Text>
                <Text style={{ color: '#F1F1E9', fontSize: 11 }}>{reel.category} · Video by {reel.creator} · Pixabay</Text>
                <Text style={{ color: '#F1F1E9', fontFamily: typography.mono, fontSize: 9 }}>
                  {paused ? 'PAUSED' : Platform.OS === 'web' ? 'SCROLL OR SWIPE FOR NEXT' : 'SWIPE UP FOR NEXT'} · {reel.durationSeconds}s
                </Text>
                {soundtrack ? (
                  <Text numberOfLines={1} style={{ color: colors.accent, fontSize: 10 }}>
                    CC0 sound · {soundtrack.name} by {soundtrack.creator}
                  </Text>
                ) : null}
              </View>
            </>
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing[24], gap: spacing[12] }}>
              {loading ? <ActivityIndicator color={colors.accent} /> : <Feather name="film" size={28} color={colors.accent} />}
              <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 18, textAlign: 'center' }}>
                {loading ? 'Finding your next destination…' : 'No personalized travel videos are available right now.'}
              </Text>
              {error ? <Text accessibilityRole="alert" style={{ color: colors.offline, textAlign: 'center' }}>{error}</Text> : null}
              {!loading && online ? (
                <Pressable accessibilityRole="button" onPress={() => void refreshFeed()} style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.onAccent, fontWeight: '700' }}>{refreshing ? 'Refreshing…' : 'Refresh recommendations'}</Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </View>
        {error && reel ? <Text accessibilityRole="alert" numberOfLines={2} style={{ color: colors.offline }}>{error}</Text> : null}
        {loadingMore ? <Text style={{ color: colors.secondary, textAlign: 'center' }}>Finding more destinations…</Text> : null}
        {!online && reels.length ? (
          <Text style={{ color: colors.secondary, textAlign: 'center', fontSize: 11 }}>
            Offline actions will sync when your connection returns. Cached records are metadata only.
          </Text>
        ) : null}
      </View>
      <Modal
        visible={soundtrackModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSoundtrackModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', justifyContent: 'center', paddingTop: Math.max(insets.top, spacing[20]), paddingRight: Math.max(insets.right, spacing[20]), paddingBottom: Math.max(insets.bottom, spacing[20]), paddingLeft: Math.max(insets.left, spacing[20]) }}>
          <View style={{ maxHeight: '80%', borderRadius: radii[24], backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing[20], gap: spacing[12] }}>
            <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>CC0 · FREESOUND</Text>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 20, fontWeight: '700' }}>Licensed soundtracks</Text>
            <Text style={{ color: colors.secondary, lineHeight: 20 }}>
              Stream a CC0-licensed sound with this reel. Audio is not downloaded or available offline.
            </Text>
            {soundtrackLoading ? <ActivityIndicator color={colors.accent} /> : null}
            {soundtrackError ? <Text accessibilityRole="alert" style={{ color: colors.offline }}>{soundtrackError}</Text> : null}
            <ScrollView style={{ flexGrow: 0 }}>
              {soundtrackResults.map(item => (
                <View key={item.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: spacing[12], gap: spacing[8] }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{item.name}</Text>
                  <Text style={{ color: colors.secondary, fontSize: 12 }}>By {item.creator} · CC0 Public Domain · {item.durationSeconds}s</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Play ${item.name} by ${item.creator}`}
                    onPress={() => {
                      if (reel) setSoundtrackSelection({ providerId: reel.providerId, soundtrack: item });
                      setSoundtrackMuted(false);
                      setSoundtrackModalVisible(false);
                    }}
                    style={{ minHeight: 44, borderRadius: radii[14], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ color: colors.onAccent, fontWeight: '700' }}>Use this sound</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => {
                      void Linking.openURL(item.sourceUrl).catch(() => {
                        setSoundtrackError('The Freesound page could not be opened.');
                      });
                    }}
                  >
                    <Text style={{ color: colors.accent, fontSize: 11 }}>Open Freesound source and license</Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
            {soundtrack ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSoundtrackSelection(null);
                  setSoundtrackModalVisible(false);
                }}
                style={{ minHeight: 44, borderRadius: radii[14], backgroundColor: colors.elevated, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: colors.text, fontWeight: '700' }}>Stop soundtrack</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => setSoundtrackModalVisible(false)}
              style={{ minHeight: 44, borderRadius: radii[14], alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ color: colors.secondary, fontWeight: '700' }}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}
