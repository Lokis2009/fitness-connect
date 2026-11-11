import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { join } from 'node:path';
import type { Database } from './client';

/** Absolute path of the committed drizzle-kit SQL migrations. */
export const MIGRATIONS_FOLDER = join(__dirname, '..', '..', 'migrations');

/**
 * The folder to read migrations from: `MIGRATIONS_FOLDER` from the environment when set (a bundled
 * build keeps the SQL files somewhere else), otherwise {@link MIGRATIONS_FOLDER}.
 */
export function resolveMigrationsFolder(
  _env: Record<string, string | undefined>,
): string {
  throw new Error('not implemented');
}

/** Applies all pending SQL migrations from {@link MIGRATIONS_FOLDER}. */
export async function runMigrations(db: Database): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}
