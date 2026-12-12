import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { login, register } from './authSlice';
import { AppButton } from '../../shared/components/AppButton';
import { Field } from '../../shared/components/Field';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, PixabayPhotoImage, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { validateLogin, validateRegistration } from './authValidation';
import { getLayout } from '../../theme/tokens';
import { authProviderMode } from '../../services/api/authProviderMode';

function AuthStory({ heading, caption }: { heading: string; caption: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View style={{ flex: 1, minHeight: 540, maxWidth: 520, borderRadius: radii[28], overflow: 'hidden', backgroundColor: colors.elevated }}>
      <PixabayPhotoImage query="Italian coast travel landscape" style={{ position: 'absolute', width: '100%', height: '100%' }} />
      <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(7,12,10,0.42)' }} />
      <View style={{ flex: 1, justifyContent: 'space-between', padding: spacing[24] }}>
        <View style={{ alignSelf: 'flex-start', borderRadius: radii[8], backgroundColor: 'rgba(7,12,10,0.72)', paddingHorizontal: spacing[12], paddingVertical: spacing[8] }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>THE WORLD, OPEN</Text>
        </View>
        <View style={{ gap: spacing[12] }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>FIELD NOTES  /  ITALY</Text>
          <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: 38, fontWeight: '700', lineHeight: 44 }}>{heading}</Text>
          <Text style={{ color: '#F1F1E9', fontFamily: typography.body, fontSize: 15, lineHeight: 23 }}>{caption}</Text>
        </View>
      </View>
    </View>
  );
}

export function WelcomeScreen({ navigation }: NativeStackScreenProps<AuthStackParamList, 'Welcome'>) {
  const { colors, spacing, typography } = useTheme();
  const { width } = useWindowDimensions();
  const titleSize = width < 360 ? 40 : width < 400 ? 44 : 48;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <PixabayPhotoImage query="mountain expedition travel landscape" style={{ position: 'absolute', top: 0, right: 0, left: 0, height: '66%', opacity: 0.62 }} />
      <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(8,13,11,0.5)' }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', padding: spacing[24], paddingBottom: spacing[40], gap: spacing[16] }}>
        <BrandHeader />
        <View style={{ minHeight: 180, justifyContent: 'flex-end', gap: spacing[12], marginTop: spacing[40] }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, letterSpacing: 1.4, fontSize: 11 }}>YOUR WORLD, OPEN</Text>
          <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: titleSize, lineHeight: titleSize * 1.12, fontWeight: '900' }}>
            Discover{'\n'}without limits.
          </Text>
          <Text style={{ color: '#E4E8DE', fontFamily: typography.body, fontSize: 16, lineHeight: 24 }}>
            A living field guide for curious travellers. Explore deeply, plan boldly, and keep your journey close—even offline.
          </Text>
        </View>
        <AppButton label="Enter TerraQuest  →" onPress={() => navigation.navigate('Onboarding')} />
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Register')} style={{ alignItems: 'center', padding: spacing[12] }}>
          <Text style={{ color: '#F4F5EE', fontFamily: typography.body, fontWeight: '700' }}>Begin your expedition · Create an account</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

export function OnboardingScreen({ navigation }: NativeStackScreenProps<AuthStackParamList, 'Onboarding'>) {
  const { colors, spacing, radii, typography } = useTheme();
  const { width } = useWindowDimensions();
  const titleSize = width < 360 ? 28 : width < 400 ? 32 : 36;
  const [step, setStep] = useState(0);
  const slides = [
    {
      icon: 'compass',
      eyebrow: '01 / DISCOVER',
      title: 'The atlas comes alive.',
      body: 'Explore countries, coordinates, regions and live destination details in one field guide.',
    },
    {
      icon: 'heart',
      eyebrow: '02 / KEEP',
      title: 'Build your field journal.',
      body: 'Save favourite destinations, organise collections and keep a useful travel shortlist.',
    },
    {
      icon: 'zap',
      eyebrow: '03 / ASK',
      title: 'Plan with TerraMind.',
      body: 'Get destination context, trip ideas and travel conversations wherever your expedition leads.',
    },
  ] as const;
  const slide = slides[step]!;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ flexGrow: 1, padding: spacing[24], justifyContent: 'space-between' }}>
      <BrandHeader />
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: spacing[24] }}>
        <View style={{ width: 112, height: 112, borderRadius: radii.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name={slide.icon} size={52} color={colors.onAccent} />
        </View>
        <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 11, letterSpacing: 1.2 }}>{slide.eyebrow}</Text>
        <Text style={{ color: colors.text, fontFamily: typography.heading, fontSize: titleSize, lineHeight: titleSize * 1.2, fontWeight: '800', textAlign: 'center' }}>{slide.title}</Text>
        <Text style={{ maxWidth: 520, color: colors.secondary, fontSize: 16, lineHeight: 24, textAlign: 'center' }}>{slide.body}</Text>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 8 }}>
          {slides.map((item, index) => (
            <Pressable
              key={item.eyebrow}
              accessibilityRole="tab"
              accessibilityLabel={`Onboarding step ${index + 1}`}
              accessibilityState={{ selected: step === index }}
              onPress={() => setStep(index)}
              style={{ width: step === index ? 28 : 10, height: 10, borderRadius: radii.pill, backgroundColor: step === index ? colors.accent : colors.border }}
            />
          ))}
        </View>
      </View>
      <View style={{ gap: spacing[12] }}>
        <AppButton
          label={step === slides.length - 1 ? 'Start exploring' : 'Continue'}
          onPress={() => {
            if (step < slides.length - 1) setStep(value => value + 1);
            else navigation.navigate('Login');
          }}
        />
        {step > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setStep(value => value - 1)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.secondary }}>Back</Text>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

export function LoginScreen({ navigation }: NativeStackScreenProps<AuthStackParamList, 'Login'>) {
  const { colors, spacing } = useTheme();
  const { width } = useWindowDimensions();
  const isDesktop = getLayout(width).isDesktop;
  const dispatch = useAppDispatch();
  const { loading, error } = useAppSelector(state => state.auth);
  const usesDummyJson = authProviderMode === 'dummyjson';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [errors, setErrors] = useState<{ username?: string; password?: string }>({});

  function submit() {
    const next = validateLogin(email, password);
    setErrors(next);
    if (Object.keys(next).length === 0) void dispatch(login({ email: email.trim(), password }));
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: spacing[24], backgroundColor: colors.background }}>
      <PixabayPhotoImage query="travel road landscape mountain expedition" style={{ position: 'absolute', top: 0, right: 0, left: 0, height: 240, opacity: 0.18 }} />
      <View style={{ width: '100%', maxWidth: isDesktop ? 1120 : 480, alignSelf: 'center', flexDirection: isDesktop ? 'row' : 'column', alignItems: 'center', gap: spacing[32] }}>
      <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: spacing[20] }}>
        <BrandHeader />
        <ScreenIntro eyebrow="Your expedition continues" title="Welcome back." description="Sign in to pick up where you left off." />
        <Field
          label={usesDummyJson ? 'DummyJSON username' : 'Email address'}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType={usesDummyJson ? 'default' : 'email-address'}
          textContentType="username"
          error={errors.username}
          onSubmitEditing={submit}
        />
        {usesDummyJson ? (
          <Text style={{ color: colors.secondary, fontSize: 12, lineHeight: 18 }}>
            Assignment mode uses existing DummyJSON accounts. Simulated registrations do not create persistent users.
          </Text>
        ) : null}
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!visible}
          textContentType="password"
          onSubmitEditing={submit}
          error={errors.password}
          suffix={
            <Pressable accessibilityRole="button" accessibilityLabel={visible ? 'Hide password' : 'Show password'} onPress={() => setVisible(value => !value)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Feather name={visible ? 'eye-off' : 'eye'} size={20} color={colors.secondary} />
            </Pressable>
          }
        />
        {error ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text> : null}
        <AppButton label={loading ? 'Signing in…' : 'Sign in'} onPress={submit} disabled={loading} />
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Register')} style={{ alignItems: 'center', padding: spacing[12] }}>
          <Text style={{ color: colors.secondary }}>New to TerraQuest? <Text style={{ color: colors.accent, fontWeight: '700' }}>Create account</Text></Text>
        </Pressable>
      </View>
      {isDesktop ? <AuthStory heading="Let the map surprise you." caption="Thoughtful country guides, local field notes, and one more reason to take the long way around." /> : null}
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function RegisterScreen({ navigation }: NativeStackScreenProps<AuthStackParamList, 'Register'>) {
  const { colors, spacing } = useTheme();
  const { width } = useWindowDimensions();
  const isDesktop = getLayout(width).isDesktop;
  const dispatch = useAppDispatch();
  const { loading, error } = useAppSelector(state => state.auth);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [registrationNotice, setRegistrationNotice] = useState<string | null>(null);
  const usesDummyJson = authProviderMode === 'dummyjson';

  async function submit() {
    const next = validateRegistration({ firstName, lastName, email, password, confirm });
    setErrors(next);
    if (Object.keys(next).length === 0) {
      const result = await dispatch(register({
        fullName: `${firstName.trim()} ${lastName.trim()}`,
        email: email.trim(),
        password,
        confirmPassword: confirm,
      }));
      if (register.fulfilled.match(result)) {
        if (usesDummyJson) {
          setRegistrationNotice('DummyJSON accepted a simulated registration. It does not create a persistent account; sign in with an existing DummyJSON username instead.');
        } else {
          navigation.navigate('Login');
        }
      }
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: spacing[24], backgroundColor: colors.background }}>
      <PixabayPhotoImage query="coastal village travel journey landscape" style={{ position: 'absolute', top: 0, right: 0, left: 0, height: 260, opacity: 0.18 }} />
      <View style={{ width: '100%', maxWidth: isDesktop ? 1120 : 480, alignSelf: 'center', flexDirection: isDesktop ? 'row' : 'column', alignItems: 'center', gap: spacing[32] }}>
      <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: spacing[16] }}>
        <BrandHeader />
        <ScreenIntro eyebrow="Create your field journal" title="Join the expedition." />
        {usesDummyJson ? (
          <Text style={{ color: colors.secondary, fontSize: 12, lineHeight: 18 }}>
            This mode sends a simulated registration to DummyJSON&apos;s POST /users/add endpoint. It does not create a persistent account.
          </Text>
        ) : null}
        <Text style={{ color: colors.secondary, fontSize: 12, lineHeight: 18 }}>
          Create a persistent TerraQuest account. Use 10+ characters with uppercase, lowercase, a number, and a symbol.
        </Text>
        <Field label="First name" value={firstName} onChangeText={setFirstName} error={errors.firstName} />
        <Field label="Last name" value={lastName} onChangeText={setLastName} error={errors.lastName} />
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" error={errors.email} />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!visible}
          error={errors.password}
          textContentType="newPassword"
          suffix={<Pressable accessibilityRole="button" accessibilityLabel={visible ? 'Hide passwords' : 'Show passwords'} onPress={() => setVisible(value => !value)} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Feather name={visible ? 'eye-off' : 'eye'} size={20} color={colors.secondary} /></Pressable>}
        />
        <Field label="Confirm password" value={confirm} onChangeText={setConfirm} secureTextEntry={!visible} textContentType="newPassword" onSubmitEditing={() => void submit()} error={errors.confirm} />
        {error ? <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text> : null}
        {registrationNotice ? <Text accessibilityRole="status" style={{ color: colors.offline, lineHeight: 19 }}>{registrationNotice}</Text> : null}
        <AppButton label={loading ? 'Creating account…' : 'Create account'} onPress={() => void submit()} disabled={loading} />
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Login')} style={{ alignItems: 'center', padding: spacing[12] }}>
          <Text style={{ color: colors.secondary }}>Already have an account? <Text style={{ color: colors.accent, fontWeight: '700' }}>Sign in</Text></Text>
        </Pressable>
      </View>
      {isDesktop ? <AuthStory heading="A field journal of your own." caption="Keep the places you love, shape a trip around your curiosities, and carry the atlas with you." /> : null}
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}
