import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const globalForDb = globalThis as unknown as {
  cofferPool?: Pool;
};

function getPool(): Pool {
  if (!globalForDb.cofferPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is required');
    }
    globalForDb.cofferPool = new Pool({ connectionString });
  }
  return globalForDb.cofferPool;
}

export function getDb() {
  return drizzle(getPool(), { schema });
}
