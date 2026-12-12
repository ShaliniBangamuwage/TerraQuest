import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Image,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { login, register } from './authSlice';
import { AppButton } from '../../shared/components/AppButton';
import { Field } from '../../shared/components/Field';
import { useTheme } from '../../theme/ThemeProvider';
import { BrandHeader, ScreenIntro } from '../../shared/components/ExpeditionUI';
import { validateLogin, validateRegistration } from './authValidation';
import { getLayout } from '../../theme/tokens';
import { authProviderMode } from '../../services/api/authProviderMode';
import { GoogleSignInButton } from './GoogleSignInButton';

const welcomeDestinations = [
  { image: require('../../../assets/welcome-switzerland.jpg'), name: 'Swiss Alps', country: 'Switzerland' },
  { image: require('../../../assets/welcome-japan.jpg'), name: 'Kyoto at dusk', country: 'Japan' },
  { image: require('../../../assets/welcome-sri-lanka.jpg'), name: 'Nine Arches Bridge', country: 'Sri Lanka' },
  { image: require('../../../assets/welcome-italy.jpg'), name: 'Cinque Terre', country: 'Italy' },
  { image: require('../../../assets/welcome-iceland.jpg'), name: 'Southern Iceland', country: 'Iceland' },
  { image: require('../../../assets/welcome-peru.jpg'), name: 'Machu Picchu', country: 'Peru' },
  { image: require('../../../assets/welcome-australia.jpg'), name: 'Sydney Harbour', country: 'Australia' },
  { image: require('../../../assets/welcome-tanzania.jpg'), name: 'Serengeti', country: 'Tanzania' },
];

function AuthStory({ heading, caption }: { heading: string; caption: string }) {
  const { colors, spacing, radii, typography } = useTheme();
  return (
    <View style={{ flex: 1, minHeight: 540, maxWidth: 520, borderRadius: radii[28], overflow: 'hidden', backgroundColor: colors.elevated }}>
      <Image source={require('../../../assets/welcome-italy.jpg')} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} />
      <LinearGradient colors={['rgba(7,12,10,0.34)', 'rgba(7,12,10,0.18)', 'rgba(7,12,10,0.88)']} locations={[0, 0.42, 1]} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
      <View style={{ flex: 1, justifyContent: 'space-between', padding: spacing[24] }}>
        <View style={{ alignSelf: 'flex-start', borderRadius: radii[8], backgroundColor: 'rgba(7,12,10,0.72)', paddingHorizontal: spacing[12], paddingVertical: spacing[8] }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>THE WORLD, OPEN</Text>
        </View>
        <View style={{ gap: spacing[12] }}>
          <Text style={{ color: colors.accent, fontFamily: typography.mono, fontSize: 10, letterSpacing: 1 }}>FIELD NOTES  /  ITALY</Text>
          <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: 38, fontWeight: '700', lineHeight: 44, textShadowColor: 'rgba(0,0,0,0.7)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 8 }}>{heading}</Text>
          <Text style={{ color: '#F1F1E9', fontFamily: typography.body, fontSize: 15, lineHeight: 23, textShadowColor: 'rgba(0,0,0,0.7)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 5 }}>{caption}</Text>
        </View>
      </View>
    </View>
  );
}

function AuthPhotoHeader({
  image,
  eyebrow,
  title,
}: {
  image: number;
  eyebrow: string;
  title: string;
}) {
  const { spacing, radii, typography } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ width: '100%', height: 270, overflow: 'hidden', backgroundColor: '#090D0B' }}>
      <Image source={image} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} />
      <LinearGradient
        colors={['rgba(7,12,10,0.66)', 'rgba(7,12,10,0.2)', 'rgba(7,12,10,0.9)']}
        locations={[0, 0.42, 1]}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      />
      <View style={{ flex: 1, justifyContent: 'space-between', paddingTop: insets.top + spacing[12], paddingHorizontal: spacing[24] + Math.max(insets.left, insets.right), paddingBottom: spacing[20] }}>
        <BrandHeader onImage />
        <View style={{ alignSelf: 'flex-start', gap: spacing[8], maxWidth: '100%' }}>
          <View style={{ alignSelf: 'flex-start', borderRadius: radii.pill, backgroundColor: 'rgba(7,12,10,0.78)', paddingHorizontal: spacing[12], paddingVertical: spacing[8] }}>
            <Text style={{ color: '#D4FA75', fontFamily: typography.mono, fontSize: 10, letterSpacing: 1.2 }}>{eyebrow}</Text>
          </View>
          <View style={{ alignSelf: 'flex-start', maxWidth: '100%', borderRadius: radii[16], backgroundColor: 'rgba(7,12,10,0.76)', paddingHorizontal: spacing[16], paddingVertical: spacing[12] }}>
            <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: 30, lineHeight: 36, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.7)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 6 }}>{title}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

export function WelcomeScreen({ navigation }: NativeStackScreenProps<AuthStackParamList, 'Welcome'>) {
  const { colors, spacing, typography } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const titleSize = width < 360 ? 40 : width < 400 ? 44 : 48;
  const [slideIndex, setSlideIndex] = useState(0);
  const [previousIndex, setPreviousIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [opacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active) setReducedMotion(value);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const goToSlide = useCallback((nextIndex: number) => {
    const next = (nextIndex + welcomeDestinations.length) % welcomeDestinations.length;
    if (next === slideIndex) return;
    setPreviousIndex(slideIndex);
    setSlideIndex(next);
    opacity.setValue(reducedMotion ? 1 : 0);
    Animated.timing(opacity, {
      toValue: 1,
      duration: reducedMotion ? 0 : 850,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [opacity, reducedMotion, slideIndex]);

  useEffect(() => {
    if (!focused || reducedMotion) return;
    const timer = setInterval(() => goToSlide(slideIndex + 1), 6500);
    return () => clearInterval(timer);
  }, [focused, goToSlide, reducedMotion, slideIndex]);

  const swipeHandlers = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      Math.abs(gesture.dx) > 24 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dx < -45) goToSlide(slideIndex + 1);
      else if (gesture.dx > 45) goToSlide(slideIndex - 1);
    },
  }).panHandlers, [goToSlide, slideIndex]);
  const currentDestination = welcomeDestinations[slideIndex]!;
  const previousDestination = welcomeDestinations[previousIndex]!;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar barStyle="light-content" />
      <Image source={previousDestination.image} resizeMode="cover" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%' }} />
      <Animated.Image source={currentDestination.image} resizeMode="cover" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%', opacity }} />
      <LinearGradient
        colors={['rgba(7,12,10,0.48)', 'rgba(7,12,10,0.16)', 'rgba(7,12,10,0.9)']}
        locations={[0, 0.4, 1]}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      />
      <View
        {...swipeHandlers}
        style={{
          flex: 1,
          justifyContent: 'space-between',
          paddingTop: insets.top + spacing[12],
          paddingBottom: Math.max(insets.bottom, spacing[16]),
          paddingHorizontal: spacing[24] + Math.max(insets.left, insets.right),
        }}
      >
        <BrandHeader onImage />
        <View style={{ maxWidth: 620, alignSelf: 'center', width: '100%', gap: spacing[16] }}>
          <View style={{ alignSelf: 'flex-start', borderRadius: 999, backgroundColor: 'rgba(7,12,10,0.76)', paddingHorizontal: spacing[12], paddingVertical: spacing[8] }}>
            <Text style={{ color: '#D4FA75', fontFamily: typography.mono, letterSpacing: 1.4, fontSize: 11 }}>
              {currentDestination.name.toUpperCase()}  ·  {currentDestination.country.toUpperCase()}
            </Text>
          </View>
          <Text style={{ color: '#FFFFFF', fontFamily: typography.heading, fontSize: titleSize, lineHeight: titleSize * 1.08, fontWeight: '900', textShadowColor: 'rgba(0,0,0,0.78)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 9 }}>
            Beyond the{'\n'}ordinary.
          </Text>
          <Text style={{ color: '#F1F1E9', fontFamily: typography.body, fontSize: 16, lineHeight: 24, textShadowColor: 'rgba(0,0,0,0.78)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 }}>
            Discover places. Create memories.
          </Text>
          <View
            accessibilityRole="progressbar"
            accessibilityLabel={`Featured destination ${slideIndex + 1} of ${welcomeDestinations.length}: ${currentDestination.name}, ${currentDestination.country}`}
            accessibilityValue={{ min: 1, max: welcomeDestinations.length, now: slideIndex + 1 }}
            style={{ flexDirection: 'row', gap: 8, paddingTop: spacing[8] }}
          >
            {welcomeDestinations.map((destination, index) => (
              <View
                key={destination.country}
                accessibilityElementsHidden
                style={{
                  width: slideIndex === index ? 26 : 8,
                  height: 8,
                  borderRadius: 999,
                  backgroundColor: slideIndex === index ? '#D4FA75' : 'rgba(255,255,255,0.65)',
                }}
              />
            ))}
          </View>
          <AppButton label="Start exploring" onPress={() => navigation.navigate('Onboarding')} style={{ marginTop: spacing[8] }} />
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('Login')}
            style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: '#F4F5EE', fontFamily: typography.body, fontWeight: '600' }}>
              Already a traveller? <Text style={{ color: '#D4FA75', fontWeight: '800' }}>Sign in</Text>
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export function OnboardingScreen({ navigation }: NativeStackScreenProps<AuthStackParamList, 'Onboarding'>) {
  const { colors, spacing, radii, typography } = useTheme();
  const insets = useSafeAreaInsets();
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
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{
      flexGrow: 1,
      paddingTop: insets.top + spacing[24],
      paddingBottom: Math.max(insets.bottom, spacing[16]) + spacing[24],
      paddingHorizontal: spacing[24] + Math.max(insets.left, insets.right),
      justifyContent: 'space-between',
    }}>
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
  const insets = useSafeAreaInsets();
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
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: 'center',
        paddingTop: isDesktop ? insets.top + spacing[24] : 0,
        paddingBottom: Math.max(insets.bottom, spacing[16]) + spacing[16],
        paddingHorizontal: isDesktop ? spacing[24] + Math.max(insets.left, insets.right) : 0,
        backgroundColor: colors.background,
      }}
    >
      <StatusBar barStyle="light-content" />
      <View style={{ width: '100%', maxWidth: isDesktop ? 1120 : 480, alignSelf: 'center', flexDirection: isDesktop ? 'row' : 'column', alignItems: 'center', gap: spacing[24] }}>
      {isDesktop ? <AuthStory heading="Let the map surprise you." caption="Thoughtful country guides, local field notes, and one more reason to take the long way around." /> : (
        <AuthPhotoHeader
          image={require('../../../assets/welcome-peru.jpg')}
          eyebrow="YOUR EXPEDITION CONTINUES"
          title="Welcome back."
        />
      )}
      <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: spacing[16], paddingHorizontal: isDesktop ? 0 : spacing[20] + Math.max(insets.left, insets.right), paddingTop: isDesktop ? 0 : spacing[20] }}>
        {isDesktop ? <BrandHeader /> : null}
        {isDesktop ? <ScreenIntro eyebrow="Your expedition continues" title="Welcome back." description="Sign in to pick up where you left off." /> : null}
        <GoogleSignInButton />
        <Text style={{ color: colors.secondary, fontSize: 12, textAlign: 'center', letterSpacing: 0.5 }}>OR CONTINUE WITH EMAIL</Text>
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
        {error && error !== 'Signed out locally; the server could not invalidate the session while offline.' ? (
          <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text>
        ) : null}
        <AppButton label={loading ? 'Signing in…' : 'Sign in'} onPress={submit} disabled={loading} />
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Register')} style={{ alignItems: 'center', padding: spacing[12] }}>
          <Text style={{ color: colors.secondary }}>New to TerraQuest? <Text style={{ color: colors.accent, fontWeight: '700' }}>Create account</Text></Text>
        </Pressable>
      </View>
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function RegisterScreen({ navigation }: NativeStackScreenProps<AuthStackParamList, 'Register'>) {
  const { colors, spacing } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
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
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: 'center',
        paddingTop: isDesktop ? insets.top + spacing[24] : 0,
        paddingBottom: Math.max(insets.bottom, spacing[16]) + spacing[16],
        paddingHorizontal: isDesktop ? spacing[24] + Math.max(insets.left, insets.right) : 0,
        backgroundColor: colors.background,
      }}
    >
      <StatusBar barStyle="light-content" />
      <View style={{ width: '100%', maxWidth: isDesktop ? 1120 : 480, alignSelf: 'center', flexDirection: isDesktop ? 'row' : 'column', alignItems: 'center', gap: spacing[24] }}>
      {isDesktop ? <AuthStory heading="A field journal of your own." caption="Keep the places you love, shape a trip around your curiosities, and carry the atlas with you." /> : (
        <AuthPhotoHeader
          image={require('../../../assets/welcome-japan.jpg')}
          eyebrow="CREATE YOUR FIELD JOURNAL"
          title="Join the expedition."
        />
      )}
      <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: spacing[16], paddingHorizontal: isDesktop ? 0 : spacing[20] + Math.max(insets.left, insets.right), paddingTop: isDesktop ? 0 : spacing[20] }}>
        {isDesktop ? <BrandHeader /> : null}
        {isDesktop ? <ScreenIntro eyebrow="Create your field journal" title="Join the expedition." /> : null}
        <GoogleSignInButton />
        <Text style={{ color: colors.secondary, fontSize: 12, textAlign: 'center', letterSpacing: 0.5 }}>OR CREATE AN ACCOUNT WITH EMAIL</Text>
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
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}
