export type DbFilter = { column: string; op: "eq" | "neq" | "in"; value: unknown }

export type DbRequest = {
  table: string
  action: "select" | "insert" | "update" | "delete"
  // Columns to return ("*" or a comma-separated list). For writes, omitted means return nothing.
  select?: string
  values?: Record<string, unknown> | Record<string, unknown>[]
  filters?: DbFilter[]
  order?: { column: string; ascending?: boolean }[]
}

export type DbError = Error & { code: string; details?: string | null }
