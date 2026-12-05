import type { SQLiteDatabase } from 'expo-sqlite';

const CURRENT_SCHEMA_VERSION = 4;

export async function initializeDatabase(database: SQLiteDatabase): Promise<void> {
  const version = await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (!version) {
    throw new Error('Unable to read the TerraQuest database schema version');
  }
  if (version.user_version > CURRENT_SCHEMA_VERSION) {
    throw new Error(
      `Database schema ${version.user_version} is newer than supported schema ${CURRENT_SCHEMA_VERSION}`,
    );
  }
  if (version.user_version === CURRENT_SCHEMA_VERSION) {
    return;
  }

  await database.withTransactionAsync(async () => {
    await database.execAsync(`
      CREATE TABLE IF NOT EXISTS countries (
        code TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS favourites (
        country_code TEXT PRIMARY KEY NOT NULL,
        country_snapshot TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS collections (
        id TEXT PRIMARY KEY NOT NULL,
        remote_id TEXT,
        name TEXT NOT NULL,
        country_codes TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    const collectionColumns = await database.getAllAsync<{ name: string }>(
      'PRAGMA table_info(collections)',
    );
    if (!collectionColumns.some(column => column.name === 'remote_id')) {
      await database.execAsync('ALTER TABLE collections ADD COLUMN remote_id TEXT');
    }
    if (version.user_version < 4) {
      await database.execAsync(`
        ALTER TABLE collections RENAME TO collections_legacy;
        CREATE TABLE collections (
          id TEXT PRIMARY KEY NOT NULL,
          remote_id TEXT,
          name TEXT NOT NULL,
          country_codes TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        INSERT INTO collections (id, remote_id, name, country_codes, updated_at)
          SELECT id, remote_id, name, country_codes, updated_at FROM collections_legacy;
        DROP TABLE collections_legacy;
      `);
    }
    await database.execAsync(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION}`);
  });
}
