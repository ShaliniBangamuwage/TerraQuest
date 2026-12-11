import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';
import { useEffect } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { store } from './src/app/store';
import { DatabaseProvider } from './src/app/providers/DatabaseProvider';
import AppNavigator from './src/navigation/AppNavigator';
import { ThemeProvider } from './src/theme/ThemeProvider';
import { loadAsync } from 'expo-font';

export default function App() {
  useEffect(() => {
    void loadAsync({
      Feather: require('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Feather.ttf'),
    }).catch(() => undefined);
    if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const fonts = document.createElement('link');
    fonts.rel = 'stylesheet';
    fonts.href = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Manrope:wght@400;500;600;700;800&family=Space+Grotesk:wght@400;500;600;700&display=swap';
    document.head.appendChild(fonts);
    return () => { document.head.removeChild(fonts); };
  }, []);

  return (
    <Provider store={store}>
      <SafeAreaProvider>
        <DatabaseProvider>
          <GestureHandlerRootView style={styles.root}>
            <ThemeProvider>
              <AppNavigator />
            </ThemeProvider>
          </GestureHandlerRootView>
        </DatabaseProvider>
      </SafeAreaProvider>
    </Provider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
