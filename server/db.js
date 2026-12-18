// =========================================================
// OWNER: Developer 1 · Jhon Matthew Bitangcor
// db.js: connection to the PostgreSQL database (Supabase).
//
//   query(sql, params)   → run one parameterised query
//   transaction(fn)      → run several queries as one unit;
//                          if anything throws, all of it is undone
//
// Always pass values as params ($1, $2 …), never by joining
// strings, so user input can't change the SQL (SRS 7.4).
// =========================================================
const { Pool, types } = require('pg');

// Return NUMERIC columns (money) as JavaScript numbers instead of strings.
types.setTypeParser(1700, (value) => (value === null ? null : parseFloat(value)));
// Return DATE columns as plain text like "2026-12-18" (no time zone surprises).
types.setTypeParser(1082, (value) => value);

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
    console.error('DATABASE_URL is missing. Copy .env.example to .env and fill it in.');
    process.exit(1);
}

// Supabase needs SSL. A local database usually doesn't.
const useSsl = process.env.DATABASE_SSL
    ? process.env.DATABASE_SSL === 'true'
    : /supabase\.(co|com)/.test(connectionString);

const pool = new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: 10,
});

pool.on('error', (err) => console.error('Database connection error:', err.message));

async function query(text, params = []) {
    return pool.query(text, params);
}

async function transaction(work) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

module.exports = { pool, query, transaction };
