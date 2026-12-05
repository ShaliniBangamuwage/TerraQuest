import { Pressable, Text, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';

export function AppButton({
  label,
  onPress,
  disabled,
  style,
  tone = 'accent',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  tone?: 'accent' | 'surface';
}) {
  const { colors, radii, spacing, typography } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 48,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: radii[14],
          paddingHorizontal: spacing[20],
          backgroundColor: tone === 'accent' ? colors.accent : colors.surface,
          borderWidth: tone === 'surface' ? 1 : 0,
          borderColor: colors.border,
          opacity: disabled ? 0.55 : pressed ? 0.82 : 1,
          transform: [{ scale: pressed && !disabled ? 0.985 : 1 }],
        },
        style,
      ]}
    >
      <Text
        style={{
          color: tone === 'accent' ? colors.onAccent : colors.text,
          fontFamily: typography.body,
          fontWeight: '700',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
