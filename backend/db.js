/**
 * db.js (Version 2 Isolated)
 *
 * PostgreSQL (Supabase) connection pool.
 * Uses process.env.DATABASE_URL ONLY when configured for a dedicated Version 2 database.
 * Explicitly blocks falling back to Version 1's shared Supabase database so V1 data
 * never leaks into Version 2.
 */

const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config();

const DB_SCHEMA = process.env.DB_SCHEMA || 'public';
const rawUrl = (process.env.DATABASE_URL || '').trim();
const isV1SharedDb = (rawUrl.includes('pkkybrufkepilpprcvph.supabase.co') || rawUrl.includes('supabase.co') || rawUrl.includes('supabase.com')) && process.env.ALLOW_SHARED_V1_DB !== 'true';

let pool;

if (!rawUrl || isV1SharedDb) {
  if (isV1SharedDb) {
    console.log('[DB-V2] Blocked Version 1 shared Supabase DB; running isolated in local V2 storage mode.');
  } else {
    console.log('[DB-V2] No V2 DATABASE_URL configured; running isolated in local V2 storage mode.');
  }
  pool = {
    query: async () => {
      throw new Error('V2_LOCAL_MODE_ISOLATED');
    },
    connect: async () => {
      throw new Error('V2_LOCAL_MODE_ISOLATED');
    },
    on: () => {},
    end: async () => {},
  };
} else {
  pool = new Pool({
    connectionString: rawUrl,
    ssl: { rejectUnauthorized: false },
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
    options: `-c search_path=${DB_SCHEMA === 'public' ? 'public' : DB_SCHEMA}`,
  });

  pool.on('error', (err) => {
    console.error('Unexpected database error:', err);
  });
}

module.exports = pool;
