// Database access.
// Localhost: an embedded Postgres (PGlite) stored in ./data, so no Docker or install is needed.
// Hosted: set DATABASE_URL and the same code talks to any Postgres (Supabase, Neon, RDS...).

import fs from 'node:fs';
import { migrations } from './migrations.js';

const store = (globalThis.__avacastDb ??= { promise: null });

function queryable(raw) {
  return {
    query: (sql, params = []) => raw.query(sql, params),
    rows: async (sql, params = []) => (await raw.query(sql, params)).rows,
    one: async (sql, params = []) => (await raw.query(sql, params)).rows[0] ?? null,
  };
}

async function openPglite() {
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR || './data/pgdata';
  const parent = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '';
  if (parent) fs.mkdirSync(parent, { recursive: true });
  const pg = new PGlite(dir);
  await pg.waitReady;
  return {
    kind: 'pglite',
    raw: { query: (s, p) => pg.query(s, p) },
    exec: (s) => pg.exec(s),
    transaction: (fn) => pg.transaction((tx) => fn({ query: (s, p) => tx.query(s, p) })),
  };
}

async function openPg() {
  const mod = await import('pg');
  const { Pool } = mod.default ?? mod;
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === '1' ? { rejectUnauthorized: false } : undefined,
  });
  return {
    kind: 'pg',
    raw: { query: (s, p) => pool.query(s, p) },
    exec: (s) => pool.query(s),
    transaction: async (fn) => {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const out = await fn({ query: (s, p) => c.query(s, p) });
        await c.query('commit');
        return out;
      } catch (e) {
        await c.query('rollback');
        throw e;
      } finally {
        c.release();
      }
    },
  };
}

async function migrate(conn) {
  await conn.exec(
    `create table if not exists _migrations (name text primary key, ran_at timestamptz not null default now())`
  );
  const done = new Set((await conn.rows('select name from _migrations')).map((r) => r.name));
  for (const m of migrations) {
    if (done.has(m.name)) continue;
    await conn.exec(m.sql);
    await conn.query('insert into _migrations (name) values ($1)', [m.name]);
  }
}

async function init() {
  const base = process.env.DATABASE_URL ? await openPg() : await openPglite();
  const conn = {
    kind: base.kind,
    exec: base.exec,
    ...queryable(base.raw),
    tx: (fn) => base.transaction((t) => fn(queryable(t))),
  };
  await migrate(conn);
  const { ensureBaseline, seedDemoIfEmpty } = await import('./seed.js');
  await ensureBaseline(conn);
  await seedDemoIfEmpty(conn);
  return conn;
}

export function getDb() {
  if (!store.promise) {
    store.promise = init().catch((e) => {
      store.promise = null;
      throw e;
    });
  }
  return store.promise;
}

// Lazy shortcuts used throughout the app. Inside db.tx(fn) use the "t" argument, not db.
export const db = {
  query: async (s, p) => (await getDb()).query(s, p),
  rows: async (s, p) => (await getDb()).rows(s, p),
  one: async (s, p) => (await getDb()).one(s, p),
  tx: async (fn) => (await getDb()).tx(fn),
};
