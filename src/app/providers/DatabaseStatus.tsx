import { Component, type ReactNode } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';

export function DatabaseLoading() {
  return (
    <View accessibilityRole="progressbar" style={styles.container}>
      <Text style={styles.title}>Preparing offline storage…</Text>
    </View>
  );
}

export function DatabaseError({
  error,
  onRetry,
  onContinue,
}: {
  error: Error;
  onRetry: () => void;
  onContinue?: () => void;
}) {
  return (
    <View style={styles.container}>
      <Text accessibilityRole="alert" style={styles.title}>
        Offline storage could not be initialized.
      </Text>
      <Text style={styles.description}>
        Your saved travel data is still on this device. Check storage access and try again.
      </Text>
      <Text accessibilityLiveRegion="polite" style={styles.description}>
        {error.message}
      </Text>
      <Button title="Retry" onPress={onRetry} />
      {onContinue ? <Button title="Continue without offline storage" onPress={onContinue} /> : null}
    </View>
  );
}

export function DatabaseErrorBoundary({
  children,
  onRetry,
}: {
  children: ReactNode;
  onRetry: () => void;
}) {
  return <DatabaseErrorBoundaryClass onRetry={onRetry}>{children}</DatabaseErrorBoundaryClass>;
}

type BoundaryProps = {
  children: ReactNode;
  onRetry: () => void;
};

type BoundaryState = {
  error: Error | null;
};

class DatabaseErrorBoundaryClass extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  override render() {
    return this.state.error ? (
      <DatabaseError error={this.state.error} onRetry={this.props.onRetry} />
    ) : (
      this.props.children
    );
  }
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flex: 1,
    gap: 12,
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  description: {
    maxWidth: 360,
    textAlign: 'center',
  },
});
