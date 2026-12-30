// The database on Android: expo-sqlite through Drizzle, migrated once before screens read it.
import {
  createIdGenerator,
  type Db,
  freeingStatements,
  migrateSafely,
  nameAddonServers,
  plainBox,
  schema,
  sealStoredSecrets,
  setSecretBox,
  type StatementClient,
} from '@lelap/core';
import migrations from '@lelap/core/migrations';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { getRandomBytes } from 'expo-crypto';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { loadSecretBox } from './secrets';
import { startupMark } from './startup';

const sqlite = openDatabaseSync('lelap.db');
sqlite.execSync('PRAGMA journal_mode = WAL;');

// Drizzle only prepares statements on it, so the wrapped part is all it needs.
const freeing = freeingStatements(sqlite as unknown as StatementClient);
const expoDb = drizzle(freeing as unknown as SQLiteDatabase, { schema });

export const db: Db = expoDb;

// Before anything reads the database, the UI and background runs alike. If the key store fails,
// sealed secrets stay unread this run and nothing is cleaned up, so nothing is lost.
let secretsLoaded = false;
try {
  setSecretBox(loadSecretBox());
  secretsLoaded = true;
} catch (error) {
  setSecretBox(plainBox);
  console.warn('The key store could not be read', error);
}

export const newId = createIdGenerator((n) => getRandomBytes(n));

let opening: Promise<void> | null = null;

/**
 * Runs pending migrations once, then switches foreign keys on (core relies on cascades when a
 * rescan regroups books). The screens and a background run wait for the same one, so opening the
 * app during a background run never migrates twice.
 */
export function openDb(): Promise<void> {
  opening ??= migrateSafely(db, () => migrate(expoDb, migrations)).then(
    () => {
      // Seals secrets older versions stored in plain text; notices ones this phone can't open.
      if (secretsLoaded) sealStoredSecrets(db, Date.now());
      try {
        nameAddonServers(db, Date.now());
      } catch (error) {
        // The library opens without; the next start tries again.
        console.warn('Naming the servers failed', error);
      }
    },
    (error: unknown) => {
      // The next one to ask tries again.
      opening = null;
      throw error;
    },
  );
  return opening;
}

/** Opens the database for the screens, which wait for `ready`. */
export function useDbReady(): { ready: boolean; error: Error | null } {
  const [status, setStatus] = useState<{ ready: boolean; error: Error | null }>({
    ready: false,
    error: null,
  });
  useEffect(() => {
    startupMark('db-migrating');
    openDb().then(
      () => {
        startupMark('db-migrated');
        setStatus({ ready: true, error: null });
      },
      (error: unknown) =>
        setStatus({
          ready: false,
          error: error instanceof Error ? error : new Error(String(error)),
        }),
    );
  }, []);
  return status;
}
