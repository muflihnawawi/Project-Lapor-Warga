import mysql from 'mysql2/promise';

const g = globalThis;

export const pool =
  g.__laporwargaPool ||
  (g.__laporwargaPool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'laporwarga',
    connectionLimit: 10,
    timezone: 'Z',
    decimalNumbers: true,
    charset: 'utf8mb4',
  }));

export async function query(sql, params = [], conn = pool) {
  const [rows] = await conn.query(sql, params);
  return rows;
}

export async function queryOne(sql, params = [], conn = pool) {
  const rows = await query(sql, params, conn);
  return rows[0] || null;
}

/**
 * Jalankan fn dalam transaksi. Hook yang didaftarkan lewat `afterCommit(conn, fn)` baru dijalankan
 * setelah COMMIT berhasil (mis. event real-time), dan dibuang bila transaksi di-rollback.
 */
export async function transaction(fn) {
  const conn = await pool.getConnection();
  conn.__afterCommit = [];
  let hooks = [];
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    hooks = conn.__afterCommit;
    return result;
  } catch (e) {
    try { await conn.rollback(); } catch {}
    throw e;
  } finally {
    conn.__afterCommit = null;
    conn.release();
    for (const h of hooks) h();
  }
}

/** Jadwalkan fn setelah transaksi `conn` commit; tanpa transaksi, dijalankan segera (asinkron). */
export function afterCommit(conn, fn) {
  const run = () => Promise.resolve().then(fn).catch((e) => console.error('[afterCommit]', e));
  if (conn && Array.isArray(conn.__afterCommit)) conn.__afterCommit.push(run);
  else setImmediate(run);
}

export const uuid = () => crypto.randomUUID();
