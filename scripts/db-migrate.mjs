// Applies db/migrations/*.sql in order, recording each in schema_migrations.
// Usage: npm run db:migrate
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import pg from "pg"

const migrationsDir = path.join(import.meta.dirname, "..", "db", "migrations")
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()

await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
  name TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ DEFAULT NOW()
)`)
const { rows } = await client.query("SELECT name FROM schema_migrations")
const applied = new Set(rows.map((r) => r.name))

const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort()
for (const file of files) {
  if (applied.has(file)) continue
  const sql = await readFile(path.join(migrationsDir, file), "utf8")
  try {
    await client.query("BEGIN")
    await client.query(sql)
    await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file])
    await client.query("COMMIT")
    console.log(`applied ${file}`)
  } catch (error) {
    await client.query("ROLLBACK")
    console.error(`failed ${file}: ${error.message}`)
    process.exitCode = 1
    break
  }
}

await client.end()
