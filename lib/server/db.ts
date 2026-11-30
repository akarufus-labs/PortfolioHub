import "server-only"
import pg from "pg"

// Return NUMERIC as numbers and DATE as plain "YYYY-MM-DD" strings
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => parseFloat(value))
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value)

// Reuse one pool across dev hot reloads
const globalForDb = globalThis as unknown as { dbPool?: pg.Pool }

export const pool = globalForDb.dbPool ?? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 })
if (process.env.NODE_ENV !== "production") globalForDb.dbPool = pool
