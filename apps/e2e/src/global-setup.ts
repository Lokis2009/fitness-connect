import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { ADMIN_DATABASE_URL, API_ENV, E2E_DATABASE_NAME, E2E_DATABASE_URL } from './stack';

async function ensureDatabase(): Promise<void> {
  const admin = new Client({ connectionString: ADMIN_DATABASE_URL });
  await admin.connect();
  try {
    const existing = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [
      E2E_DATABASE_NAME,
    ]);
    if (existing.rowCount === 0) {
      await admin.query(`CREATE DATABASE ${E2E_DATABASE_NAME}`);
    }
  } finally {
    await admin.end();
  }
}

function runDatabaseTask(task: 'migrate' | 'seed'): void {
  const result = spawnSync('pnpm', ['nx', 'run', `database:${task}`], {
    cwd: resolve(__dirname, '../../..'),
    stdio: 'inherit',
    env: {
      ...process.env,
      // db:seed refuses to run unless NODE_ENV is development or test.
      NODE_ENV: API_ENV['NODE_ENV'],
      DATABASE_URL: E2E_DATABASE_URL,
      NX_DAEMON: 'false',
    },
  });
  if (result.status !== 0) {
    throw new Error(`database:${task} failed against ${E2E_DATABASE_NAME}`);
  }
}

/**
 * Empties the application tables so every run starts from the seed. Tables that belong to an
 * extension (PostGIS) and the migration log (schema `drizzle`) are kept. The tables are truncated
 * rather than dropped because the API server is already connected when global setup runs.
 */
async function resetData(): Promise<void> {
  const client = new Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    const tables = await client.query<{ name: string }>(
      `SELECT c.relname AS name
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind = 'r'
          AND NOT EXISTS (
            SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e'
          )`,
    );
    if (tables.rowCount === 0) {
      return;
    }
    const names = tables.rows.map((row) => `"public"."${row.name}"`).join(', ');
    await client.query(`TRUNCATE ${names} CASCADE`);
  } finally {
    await client.end();
  }
}

export default async function globalSetup(): Promise<void> {
  await ensureDatabase();
  await resetData();
  runDatabaseTask('migrate');
  runDatabaseTask('seed');
}
