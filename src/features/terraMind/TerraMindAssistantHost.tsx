import { Feather } from '@expo/vector-icons';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { NavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from '../../navigation/types';
import { TerraMindScreen } from './TerraMindScreen';
import { useTerraMindAssistant } from './TerraMindAssistantContext';
import { useTheme } from '../../theme/ThemeProvider';

export function TerraMindAssistantHost({
  hideButton = false,
  navigation,
}: {
  hideButton?: boolean;
  navigation: NavigationContainerRef<RootStackParamList>;
}) {
  const { open, context, openAssistant, minimizeAssistant, closeAssistant } = useTerraMindAssistant();
  const { colors, radii, spacing, typography } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const desktop = width >= 1200;
  const [expanded, setExpanded] = useState(false);
  const newConversationAction = useRef<() => void>(() => undefined);
  const previousHideButton = useRef(hideButton);
  useEffect(() => {
    if (!previousHideButton.current && hideButton && open) minimizeAssistant();
    previousHideButton.current = hideButton;
  }, [hideButton, open, minimizeAssistant]);

  const registerNewConversation = useCallback((action: () => void) => {
    newConversationAction.current = action;
  }, []);
  const buttonBottom = desktop ? 24 : Math.max(insets.bottom, 8) + 82;

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
      {!hideButton && !open ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open TerraMind travel assistant"
          onPress={() => openAssistant()}
          style={({ pressed }) => ({
            position: 'absolute',
            right: desktop ? 24 : 18,
            bottom: buttonBottom,
            width: 58,
            height: 58,
            borderRadius: radii[20],
            backgroundColor: colors.accent,
            borderWidth: 1,
            borderColor: colors.background,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: '#000000',
            shadowOpacity: 0.26,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
            elevation: 8,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          })}
        >
          <Feather name="zap" size={23} color={colors.onAccent} />
          <Feather name="star" size={9} color={colors.onAccent} style={{ position: 'absolute', top: 12, right: 13 }} />
        </Pressable>
      ) : null}
      <View
        pointerEvents={open ? 'auto' : 'none'}
        style={{
          display: open ? 'flex' : 'none',
          position: 'absolute',
          left: desktop ? undefined : expanded ? 0 : 8,
          right: desktop ? 24 : expanded ? 0 : 8,
          top: desktop ? undefined : expanded ? insets.top : undefined,
          bottom: desktop ? 24 : expanded ? insets.bottom : Math.max(insets.bottom, 8) + 76,
          width: desktop ? (expanded ? 520 : 390) : undefined,
          height: desktop ? (expanded ? Math.max(480, height - 48) : Math.min(height - 48, 690)) : expanded ? undefined : Math.min(height * 0.78, 660),
          borderRadius: expanded && !desktop ? 0 : radii[24],
          overflow: 'hidden',
          backgroundColor: colors.background,
          borderWidth: expanded && !desktop ? 0 : 1,
          borderColor: colors.border,
          shadowColor: '#000000',
          shadowOpacity: 0.28,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: 8 },
          elevation: 14,
        }}
      >
        <View style={{ minHeight: 58, paddingTop: spacing[8], paddingHorizontal: spacing[12], backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: spacing[8] }}>
          <View style={{ width: 34, height: 34, borderRadius: radii[12], backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="zap" size={18} color={colors.onAccent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: 14, fontWeight: '700' }}>TerraMind</Text>
            <Text style={{ color: colors.secondary, fontSize: 10 }}>Your travel companion</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="New conversation" onPress={() => newConversationAction.current()} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="plus" size={19} color={colors.secondary} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Minimize assistant" onPress={minimizeAssistant} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="chevron-down" size={20} color={colors.secondary} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'Shrink assistant panel' : 'Expand assistant'} onPress={() => setExpanded(value => !value)} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name={expanded ? 'minimize-2' : 'maximize-2'} size={17} color={colors.secondary} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Close assistant" onPress={closeAssistant} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="x" size={20} color={colors.text} />
          </Pressable>
        </View>
        <View style={{ flex: 1, minHeight: 0 }}>
          <TerraMindScreen
            navigation={navigation}
            floating
            registerNewConversation={registerNewConversation}
            {...(context !== null ? { currentContext: context } : {})}
          />
        </View>
      </View>
    </View>
  );
}
