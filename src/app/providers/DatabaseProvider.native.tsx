import { useCallback, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { SQLiteProvider } from 'expo-sqlite';
import { initializeDatabase } from '../../services/database/initializeDatabase';
import {
  DatabaseErrorBoundary,
  DatabaseLoading,
} from './DatabaseStatus';

export function DatabaseProvider({ children }: PropsWithChildren) {
  const [attempt, setAttempt] = useState(0);
  const [initialized, setInitialized] = useState(false);

  const onInit = useCallback(async (database: Parameters<typeof initializeDatabase>[0]) => {
    await initializeDatabase(database);
    setInitialized(true);
  }, []);

  function retry() {
    setInitialized(false);
    setAttempt(current => current + 1);
  }

  return (
    <DatabaseErrorBoundary key={attempt} onRetry={retry}>
      <SQLiteProvider
        databaseName="terraquest.db"
        onInit={onInit}
        key={attempt}
      >
        {initialized ? children : <DatabaseLoading />}
      </SQLiteProvider>
    </DatabaseErrorBoundary>
  );
}
