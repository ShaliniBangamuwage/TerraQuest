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
  PanResponder,
  Platform,
  Pressable,
  Share,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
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
import { getPixabayReels, type PixabayReel } from '../../services/api/pixabayMedia';
import { useTheme } from '../../theme/ThemeProvider';
import { useTerraMindAssistant } from '../terraMind/TerraMindAssistantContext';
import { BrandHeader } from '../../shared/components/ExpeditionUI';
import { getLayout } from '../../theme/tokens';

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

function ReelVideo({
  reel,
  muted,
  paused,
  onPlayback,
  onWatchProgress,
  onComplete,
  onReplay,
}: {
  reel: PersonalizedReel;
  muted: boolean;
  paused: boolean;
  onPlayback: (value: PlaybackUpdate) => void;
  onWatchProgress: (watchedMs: number, percentage: number) => void;
  onComplete: (watchedMs: number, percentage: number) => void;
  onReplay: () => void;
}) {
  const player = useVideoPlayer(reel.videoUrl, videoPlayer => {
    videoPlayer.loop = true;
    videoPlayer.muted = muted;
    videoPlayer.play();
  });
  const callbacks = useRef({ onPlayback, onWatchProgress, onComplete, onReplay });

  useEffect(() => {
    callbacks.current = { onPlayback, onWatchProgress, onComplete, onReplay };
  }, [onComplete, onPlayback, onReplay, onWatchProgress]);

  useEffect(() => {
    // expo-video exposes mute as a mutable player property.
    // eslint-disable-next-line react-hooks/immutability
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') player.pause();
      else if (!paused) player.play();
    });
    if (paused || AppState.currentState !== 'active') player.pause();
    else player.play();
    return () => {
      subscription.remove();
      player.pause();
    };
  }, [player, paused]);

  useEffect(() => {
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
  }, [player]);

  return (
    <VideoView
      player={player as NonNullable<React.ComponentProps<typeof VideoView>['player']>}
      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

export function TerraReelsScreen({ navigation }: Props) {
  const userId = useAppSelector(state => state.auth.user?.id ?? 'guest');
  const { colors, spacing, radii, typography } = useTheme();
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
  const [online, setOnline] = useState(true);
  const [progress, setProgress] = useState(0);
  const [liked, setLiked] = useState<string[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [personalized, setPersonalized] = useState(true);
  const reel = reels[index];
  const likedRef = useRef(liked);
  const savedRef = useRef(saved);
  const onlineRef = useRef(online);
  const sessionIdRef = useRef<string | null>(null);
  const interactionKey = `${ACTION_PREFIX}${userId}`;
  const feedCacheKey = `${FEED_PREFIX}${userId}`;
  const pendingSingleTap = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastReportedWatch = useRef(0);
  const lastWheelAt = useRef(0);
  const currentReelRef = useRef<PersonalizedReel | undefined>(reel);
  const fallbackRotationRef = useRef(0);

  useEffect(() => { likedRef.current = liked; }, [liked]);
  useEffect(() => { savedRef.current = saved; }, [saved]);
  useEffect(() => { onlineRef.current = online; }, [online]);
  useEffect(() => { currentReelRef.current = reel; }, [reel]);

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
      if (result.connectionLost) setOnline(false);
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
      const result = await getPixabayReels(query, 12, page);
      if (result.length) {
        fallbackRotationRef.current = rotation + 1;
        return result.map(asFallbackReel);
      }
    }
    fallbackRotationRef.current = start + 3;
    throw new Error('Pixabay did not return any new travel reels.');
  }, []);

  const appendFeed = useCallback((items: PersonalizedReel[]) => {
    setReels(current => {
      const knownIds = new Set(current.map(item => item.providerId));
      const knownUrls = new Set(current.map(item => item.videoUrl));
      const unique = items.filter(item => {
        if (knownIds.has(item.providerId) || knownUrls.has(item.videoUrl)) return false;
        knownIds.add(item.providerId);
        knownUrls.add(item.videoUrl);
        return true;
      });
      const next = [...current, ...unique];
      void AsyncStorage.setItem(feedCacheKey, JSON.stringify(next))
        .catch(() => setError('Reel metadata could not be cached on this device.'));
      return next;
    });
  }, [feedCacheKey]);

  const loadFirstPage = useCallback(async (refresh = false) => {
    const activeProviderId = currentReelRef.current?.providerId;
    try {
      const response = refresh ? await refreshPersonalizedReels() : await fetchPersonalizedReels();
      setPersonalized(true);
      setError(null);
      sessionIdRef.current = response.sessionId;
      setReels(response.items);
      setIndex(Math.max(0, response.items.findIndex(item => item.providerId === activeProviderId)));
      setCursor(response.nextCursor);
      setHasMore(response.hasMore);
      setProgress(0);
      void AsyncStorage.setItem(feedCacheKey, JSON.stringify(response.items))
        .catch(() => setError('Reel metadata could not be cached on this device.'));
    } catch (cause) {
      const fallback = await getFallbackFeed();
      setPersonalized(false);
      sessionIdRef.current = null;
      setError(cause instanceof Error
        ? `Personalized feed unavailable; showing live Pixabay discoveries. ${cause.message}`
        : 'Personalized feed unavailable; showing live Pixabay discoveries.');
      setReels(fallback);
      setIndex(Math.max(0, fallback.findIndex(item => item.providerId === activeProviderId)));
      setCursor(null);
      setHasMore(true);
      setProgress(0);
      void AsyncStorage.setItem(feedCacheKey, JSON.stringify(fallback))
        .catch(() => setError('Reel metadata could not be cached on this device.'));
    }
  }, [feedCacheKey, getFallbackFeed]);

  const loadNextPage = useCallback(async () => {
    if (loadingMore || !online) return;
    setLoadingMore(true);
    try {
      if (!personalized) {
        const fallback = await getFallbackFeed();
        appendFeed(fallback);
        setHasMore(true);
        return;
      }
      if (!cursor) return;
      const response = await fetchPersonalizedReels(cursor);
      if (response.sessionId !== sessionIdRef.current) {
        sessionIdRef.current = response.sessionId;
        setReels(response.items);
        setIndex(0);
        setCursor(response.nextCursor);
        setHasMore(response.hasMore);
        setProgress(0);
        return;
      }
      appendFeed(response.items);
      setCursor(response.nextCursor);
      setHasMore(response.hasMore);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'More reels could not be loaded.');
    } finally {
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
      .then(state => { if (active) setOnline(Boolean(state.isConnected && state.isInternetReachable !== false)); })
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
              setReels(cached as PersonalizedReel[]);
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
        setProgress(0);
        setIndex(current => Math.min(current + 1, reels.length - 1));
      }
      if (gesture.dy > 45) {
        setProgress(0);
        setIndex(current => Math.max(current - 1, 0));
      }
    },
  }), [reels.length]);

  const handleWheel = useCallback((event: { deltaY: number }) => {
    if (Math.abs(event.deltaY) < 20) return;
    const now = Date.now();
    if (now - lastWheelAt.current < 450) return;
    lastWheelAt.current = now;
    setProgress(0);
    setIndex(current => Math.max(0, Math.min(current + (event.deltaY > 0 ? 1 : -1), reels.length - 1)));
  }, [reels.length]);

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
      setError('This video is not reliably matched to a country yet.');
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
      const currentId = currentReelRef.current?.providerId;
      const response = await refreshPersonalizedReels();
      sessionIdRef.current = response.sessionId;
      setReels(response.items);
      setIndex(Math.max(0, response.items.findIndex(item => item.providerId === currentId)));
      setCursor(response.nextCursor);
      setHasMore(response.hasMore);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The travel feed could not be refreshed.');
    } finally {
      setRefreshing(false);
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
                  key={reel.providerId}
                  reel={reel}
                  muted={muted}
                  paused={paused}
                  onPlayback={update => handlePlayback(update, reel)}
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
                <Pressable accessibilityRole="button" accessibilityLabel={paused ? 'Resume video' : 'Pause video'} onPress={handleTap} style={{ position: 'absolute', top: 56, right: 56, bottom: 126, left: 0 }} />
              ) : null}
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(5,9,7,0.12)' }} />
              <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.24)' }}>
                <View style={{ width: `${Math.min(progress * 100, 100)}%`, height: '100%', backgroundColor: colors.accent }} />
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={muted ? 'Unmute video and enable sound' : 'Mute video'} onPress={() => setMuted(value => !value)} style={{ position: 'absolute', top: 14, right: 14, minWidth: 44, height: 40, paddingHorizontal: spacing[8], borderRadius: radii[14], backgroundColor: 'rgba(7,12,10,0.78)', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing[8] }}>
                <Feather name={muted ? 'volume-x' : 'volume-2'} size={18} color="#FFFFFF" />
                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>{muted ? 'Sound off · tap' : 'Sound on'}</Text>
              </Pressable>
              <View style={{ position: 'absolute', right: 12, bottom: 92, alignItems: 'center', gap: actionGap }}>
                <Pressable accessibilityRole="button" accessibilityLabel={isLiked ? 'Unlike reel' : 'Like reel'} onPress={() => toggleLike(reel)} style={[actionButtonBase, { backgroundColor: 'rgba(7,12,10,0.72)' }]}>
                  <Feather name="heart" size={20} color={isLiked ? colors.accent : '#FFFFFF'} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={isSaved ? 'Unsave reel' : 'Save reel'} onPress={() => toggleSave(reel)} style={[actionButtonBase, { backgroundColor: 'rgba(7,12,10,0.72)' }]}>
                  <Feather name="bookmark" size={19} color={isSaved ? colors.accent : '#FFFFFF'} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Ask TerraMind about this reel" onPress={() => askTerraMind(reel)} style={[actionButtonBase, { backgroundColor: colors.accent }]}>
                  <Feather name="zap" size={20} color={colors.onAccent} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Explore this country" onPress={() => openCountry(reel)} disabled={!reel.countryCode} style={[actionButtonBase, { backgroundColor: 'rgba(7,12,10,0.72)', opacity: reel.countryCode ? 1 : 0.55 }]}>
                  <Feather name="map" size={19} color="#FFFFFF" />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Not interested in this reel" onPress={() => {
                  void sendEvents([makeEvent('NOT_INTERESTED', reel)]);
                  if (index < reels.length - 1) setIndex(index + 1);
                  else if (hasMore) void loadNextPage();
                }} style={[actionButtonBase, { backgroundColor: 'rgba(7,12,10,0.72)' }]}>
                  <Feather name="x" size={19} color="#FFFFFF" />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Share reel" onPress={() => void shareReel(reel)} style={[actionButtonBase, { backgroundColor: 'rgba(7,12,10,0.72)' }]}>
                  <Feather name="share-2" size={19} color="#FFFFFF" />
                </Pressable>
              </View>
              <View style={{ position: 'absolute', left: 16, right: 76, bottom: 16, gap: 7 }}>
                <Text numberOfLines={2} style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: 17, fontWeight: '700' }}>
                  {(reel.countryName ?? reel.tags.slice(0, 3).join(' · ')) || 'A moment from the world'}
                </Text>
                <Text style={{ color: '#F1F1E9', fontSize: 11 }}>{reel.category} · Video by {reel.creator} · Pixabay</Text>
                <Text style={{ color: '#F1F1E9', fontFamily: typography.mono, fontSize: 9 }}>
                  {paused ? 'PAUSED' : Platform.OS === 'web' ? 'SCROLL OR SWIPE FOR NEXT' : 'SWIPE UP FOR NEXT'} · {reel.durationSeconds}s
                </Text>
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
    </View>
  );
}
