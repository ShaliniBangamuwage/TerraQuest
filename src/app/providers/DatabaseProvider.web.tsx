import { useEffect, useState, type PropsWithChildren } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { DatabaseError, DatabaseLoading } from './DatabaseStatus';

const DATABASE_NAME = 'terraquest';
const DATABASE_VERSION = 4;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser'));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    let settled = false;
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('countries')) {
        database.createObjectStore('countries', { keyPath: 'code' });
      }
      if (!database.objectStoreNames.contains('favourites')) {
        database.createObjectStore('favourites', { keyPath: 'country_code' });
      }
      if (!database.objectStoreNames.contains('collections')) {
        database.createObjectStore('collections', { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains('travel_trips')) database.createObjectStore('travel_trips', { keyPath: 'key' });
      if (!database.objectStoreNames.contains('travel_expenses')) database.createObjectStore('travel_expenses', { keyPath: 'key' });
      if (!database.objectStoreNames.contains('travel_places')) database.createObjectStore('travel_places', { keyPath: 'key' });
      if (!database.objectStoreNames.contains('destination_packs')) database.createObjectStore('destination_packs', { keyPath: 'key' });
    };
    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      if (!settled) {
        settled = true;
        reject(request.error ?? new Error('Unable to open IndexedDB'));
      }
    };
    request.onblocked = () => {
      if (!settled) {
        settled = true;
        reject(new Error('IndexedDB upgrade is blocked by another tab'));
      }
    };
  });
}

export function DatabaseProvider({ children }: PropsWithChildren) {
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [allowBrowsing, setAllowBrowsing] = useState(false);

  useEffect(() => {
    let active = true;
    let database: IDBDatabase | null = null;

    openDatabase()
      .then(openedDatabase => {
        if (!active) {
          openedDatabase.close();
          return;
        }
        database = openedDatabase;
        database.onversionchange = () => database?.close();
        setReady(true);
      })
      .catch(cause => {
        if (active) {
          setError(cause instanceof Error ? cause : new Error(String(cause)));
        }
      });

    return () => {
      active = false;
      database?.close();
    };
  }, [attempt]);

  if (error && !allowBrowsing) {
    return (
      <DatabaseError
        error={error}
        onRetry={() => {
          setError(null);
          setReady(false);
          setAttempt(current => current + 1);
        }}
        onContinue={() => setAllowBrowsing(true)}
      />
    );
  }

  if (allowBrowsing) {
    return (
      <View style={styles.root}>
        {children}
        <View accessibilityRole="alert" style={styles.warning}>
          <Text style={styles.warningText}>Offline persistence unavailable · browsing without durable storage</Text>
        </View>
      </View>
    );
  }
  return ready ? <>{children}</> : <DatabaseLoading />;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  warning: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    borderRadius: 12,
    backgroundColor: '#FFD180',
    padding: 10,
  },
  warningText: { color: '#101310', textAlign: 'center', fontWeight: '700' },
});
