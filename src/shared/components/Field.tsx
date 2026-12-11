import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';

export function Field({
  label,
  error,
  suffix,
  ...props
}: TextInputProps & { label: string; error?: string | undefined; suffix?: React.ReactNode | undefined }) {
  const { colors, radii, spacing, typography } = useTheme();
  return (
    <View style={{ gap: spacing[8] }}>
      <Text style={{ color: colors.secondary, fontFamily: typography.body, fontSize: 13 }}>{label}</Text>
      <View style={{ position: 'relative', justifyContent: 'center' }}>
        <TextInput
          {...props}
          placeholderTextColor={colors.secondary}
          style={{
            minHeight: 52,
            borderWidth: 1,
            borderColor: error ? colors.error : colors.border,
            borderRadius: radii[12],
            backgroundColor: colors.surface,
            color: colors.text,
            paddingHorizontal: spacing[16],
            paddingRight: suffix ? 48 : spacing[16],
            fontFamily: typography.body,
          }}
        />
        {suffix ? <View style={{ position: 'absolute', right: 4, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>{suffix}</View> : null}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={{ color: colors.error, fontFamily: typography.body, fontSize: 12 }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}
