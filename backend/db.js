/**
 * db.js
 *
 * PostgreSQL (Supabase) connection pool. Replaces file-based storage.
 * Uses the DATABASE_URL environment variable (set on Render, and in
 * a local .env file for local development).
 */

const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config(); // fallback to cwd

const DEFAULT_DATABASE_URL = 'postgresql://postgres:tdzVUZ3mzXC3psWm@db.pkkybrufkepilpprcvph.supabase.co:5432/postgres';

const DB_SCHEMA = process.env.DB_SCHEMA || 'public';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || DEFAULT_DATABASE_URL,
  ssl: { rejectUnauthorized: false }, // required for Supabase connections
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
  options: `-c search_path=${DB_SCHEMA},public`,
});

pool.on('error', (err) => {
  console.error('Unexpected database error:', err);
});

module.exports = pool;
