import { NextResponse, type NextRequest } from "next/server"
import type { PoolClient } from "pg"
import { getSessionUser } from "@/lib/server/auth"
import { pool } from "@/lib/server/db"
import type { DbFilter, DbRequest } from "@/lib/db/types"

// Generic query endpoint behind lib/db/client.ts. Every table is reachable only through
// the organizations the current user is a member of.

// How each table hangs off an organization: `column` references `parent.id`
const TABLE_SCOPES: Record<string, { column: string; parent: string } | null> = {
  organizations: null,
  organization_members: { column: "organization_id", parent: "organizations" },
  portfolios: { column: "organization_id", parent: "organizations" },
  phases: { column: "portfolio_id", parent: "portfolios" },
  dataset_containers: { column: "portfolio_id", parent: "portfolios" },
  roles: { column: "portfolio_id", parent: "portfolios" },
  portfolio_items: { column: "portfolio_id", parent: "portfolios" },
  dataset_fields: { column: "container_id", parent: "dataset_containers" },
  field_phase_mappings: { column: "field_id", parent: "dataset_fields" },
  dataset_values: { column: "portfolio_item_id", parent: "portfolio_items" },
  stakeholders: { column: "portfolio_item_id", parent: "portfolio_items" },
  workpackages: { column: "portfolio_item_id", parent: "portfolio_items" },
  cost_items: { column: "portfolio_item_id", parent: "portfolio_items" },
  resource_groups: { column: "portfolio_item_id", parent: "portfolio_items" },
  resources: { column: "portfolio_item_id", parent: "portfolio_items" },
  stakeholder_roles: { column: "stakeholder_id", parent: "stakeholders" },
}

// Columns clients may never set: ownership is always the current user
const PROTECTED_COLUMNS = new Set(["id", "created_by", "created_at"])

// The current user, set per transaction in POST
const CURRENT_USER_SQL = "current_setting('app.user_id')::uuid"

const MEMBER_ORGS_SQL = `SELECT organization_id FROM organization_members WHERE user_id = ${CURRENT_USER_SQL}`

// SQL returning the ids of `table` rows the current user may access
function accessibleIdsSql(table: string): string {
  const scope = TABLE_SCOPES[table]
  if (!scope) return MEMBER_ORGS_SQL
  return `SELECT id FROM ${table} WHERE ${scope.column} IN (${accessibleIdsSql(scope.parent)})`
}

// Row-level access predicate for `table` (referenced unqualified)
function accessPredicate(table: string, action: DbRequest["action"]): string {
  const scope = TABLE_SCOPES[table]
  if (!scope) {
    // Any member can read an organization; only its creator can change or delete it
    const isMember = `id IN (${MEMBER_ORGS_SQL})`
    return action === "select" ? isMember : `(${isMember} AND created_by = ${CURRENT_USER_SQL})`
  }
  return `${scope.column} IN (${accessibleIdsSql(scope.parent)})`
}

// Membership rows grant access themselves, so writes to organization_members are checked
// against the memberships that existed before the write (excluding the written rows, $1).
// The creator of a new organization may add themselves as its first member.
const MEMBERSHIP_WRITE_PREDICATE = `(
  organization_id IN (
    SELECT organization_id FROM organization_members
    WHERE user_id = ${CURRENT_USER_SQL} AND id <> ALL($1)
  )
  OR organization_id IN (SELECT id FROM organizations WHERE created_by = ${CURRENT_USER_SQL})
)`

type ColumnInfo = Map<string, { isJson: boolean }>
let columnCache: Map<string, ColumnInfo> | null = null

async function getColumns(table: string): Promise<ColumnInfo | undefined> {
  if (!columnCache) {
    const { rows } = await pool.query<{ table_name: string; column_name: string; data_type: string }>(
      `SELECT table_name, column_name, data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = ANY($1)`,
      [Object.keys(TABLE_SCOPES)],
    )
    const cache = new Map<string, ColumnInfo>()
    for (const row of rows) {
      if (!cache.has(row.table_name)) cache.set(row.table_name, new Map())
      cache.get(row.table_name)!.set(row.column_name, { isJson: row.data_type === "jsonb" || row.data_type === "json" })
    }
    columnCache = cache
  }
  return columnCache.get(table)
}

class RequestError extends Error {
  constructor(
    message: string,
    public code: string,
    public status = 400,
  ) {
    super(message)
  }
}

function checkColumn(columns: ColumnInfo, table: string, column: string) {
  if (!columns.has(column)) {
    throw new RequestError(`Could not find the '${column}' column of '${table}'`, "unknown_column")
  }
}

function parseSelectColumns(columns: ColumnInfo, table: string, select: string | undefined): string {
  if (!select || select.trim() === "*") return "*"
  return select
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .map((c) => {
      checkColumn(columns, table, c)
      return `"${c}"`
    })
    .join(", ")
}

async function execute(client: PoolClient, req: DbRequest) {
  const table = req.table
  if (!(table in TABLE_SCOPES)) throw new RequestError(`Unknown table '${table}'`, "unknown_table", 404)
  const columns = await getColumns(table)
  if (!columns) throw new RequestError(`Unknown table '${table}'`, "unknown_table", 404)

  const params: unknown[] = []
  const addParam = (value: unknown, column?: string) => {
    const isJson = column ? columns.get(column)?.isJson : false
    params.push(isJson && value !== null && value !== undefined ? JSON.stringify(value) : value)
    return `$${params.length}${isJson ? "::jsonb" : ""}`
  }

  const filterSql = (filter: DbFilter): string => {
    checkColumn(columns, table, filter.column)
    const col = `"${filter.column}"`
    if (filter.op === "in") {
      const values = Array.isArray(filter.value) ? filter.value : []
      if (values.length === 0) return "FALSE"
      return `${col} = ANY(${addParam(values)})`
    }
    if (filter.value === null) return filter.op === "eq" ? `${col} IS NULL` : `${col} IS NOT NULL`
    return `${col} ${filter.op === "eq" ? "=" : "<>"} ${addParam(filter.value, filter.column)}`
  }

  const where = [accessPredicate(table, req.action), ...(req.filters ?? []).map(filterSql)].join(" AND ")
  const returning = req.select === undefined ? null : parseSelectColumns(columns, table, req.select)

  if (req.action === "select") {
    let sql = `SELECT ${parseSelectColumns(columns, table, req.select)} FROM ${table} WHERE ${where}`
    if (req.order?.length) {
      sql += ` ORDER BY ${req.order
        .map((o) => {
          checkColumn(columns, table, o.column)
          return `"${o.column}" ${o.ascending === false ? "DESC" : "ASC"}`
        })
        .join(", ")}`
    }
    return (await client.query(sql, params)).rows
  }

  if (req.action === "delete") {
    const { rows } = await client.query(`DELETE FROM ${table} WHERE ${where} RETURNING ${returning ?? "id"}`, params)
    return rows
  }

  // Insert/update: write, then re-check the written rows against the access rules inside the
  // same transaction so a row can't be created in (or moved to) another user's organization
  let rows: Record<string, unknown>[]
  if (req.action === "insert") {
    const records = (Array.isArray(req.values) ? req.values : [req.values]) as Record<string, unknown>[]
    if (records.length === 0) return []
    const keys = Array.from(new Set(records.flatMap((r) => Object.keys(r)))).filter((k) => !PROTECTED_COLUMNS.has(k))
    keys.forEach((k) => checkColumn(columns, table, k))
    const insertColumns = [...keys, ...(columns.has("created_by") ? ["created_by"] : [])]
    const valueRows = records.map(
      (record) =>
        `(${[
          ...keys.map((k) => (k in record ? addParam(record[k], k) : "DEFAULT")),
          ...(columns.has("created_by") ? [CURRENT_USER_SQL] : []),
        ].join(", ")})`,
    )
    const sql = `INSERT INTO ${table} (${insertColumns.map((c) => `"${c}"`).join(", ")})
      VALUES ${valueRows.join(", ")} RETURNING *`
    rows = (await client.query(sql, params)).rows
  } else if (req.action === "update") {
    const values = (req.values ?? {}) as Record<string, unknown>
    const keys = Object.keys(values).filter((k) => !PROTECTED_COLUMNS.has(k))
    keys.forEach((k) => checkColumn(columns, table, k))
    if (keys.length === 0) return []
    const sets = keys.map((k) => `"${k}" = ${addParam(values[k], k)}`)
    if (columns.has("updated_at") && !keys.includes("updated_at")) sets.push("updated_at = NOW()")
    rows = (await client.query(`UPDATE ${table} SET ${sets.join(", ")} WHERE ${where} RETURNING *`, params)).rows
  } else {
    throw new RequestError(`Unsupported action`, "bad_request")
  }

  if (rows.length > 0 && table !== "organizations") {
    const { rows: allowed } = await client.query(
      `SELECT id FROM ${table} WHERE id = ANY($1) AND ${
        table === "organization_members" ? MEMBERSHIP_WRITE_PREDICATE : accessPredicate(table, req.action)
      }`,
      [rows.map((r) => r.id)],
    )
    if (allowed.length !== rows.length) {
      throw new RequestError(`Access denied for table "${table}"`, "forbidden", 403)
    }
  }

  if (returning === null) return null
  if (returning === "*") return rows
  const picked = returning.split(", ").map((c) => c.replace(/"/g, ""))
  return rows.map((row) => Object.fromEntries(picked.map((c) => [c, row[c]])))
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser(request)
  if (!user) {
    return NextResponse.json({ data: null, error: { message: "Not authenticated", code: "401" } }, { status: 401 })
  }

  const req = (await request.json().catch(() => null)) as DbRequest | null
  if (!req?.table || !req.action) {
    return NextResponse.json({ data: null, error: { message: "Invalid request", code: "bad_request" } }, { status: 400 })
  }

  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    await client.query("SELECT set_config('app.user_id', $1, true)", [user.id])
    const data = await execute(client, req)
    await client.query("COMMIT")
    return NextResponse.json({ data, error: null })
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {})
    const err = error as { message?: string; code?: string; detail?: string }
    const status = error instanceof RequestError ? error.status : 400
    if (!(error instanceof RequestError)) console.error(`[api/db] ${req.action} ${req.table}:`, err.message)
    return NextResponse.json(
      { data: null, error: { message: err.message ?? "Database error", code: err.code ?? "", details: err.detail ?? null } },
      { status },
    )
  } finally {
    client.release()
  }
}
