import type { DbError, DbFilter, DbRequest } from "@/lib/db/types"

// Browser client for the Postgres database. Queries are built with a small chainable API
// (from/select/insert/update/delete/eq/neq/in/order/single, plus auth.*) and sent to
// app/api/db/route.ts, which enforces access rules.

type Result<T = any> = { data: T; error: DbError | null }

const toError = (error: { message?: string; code?: string; details?: string | null } | null | undefined): DbError =>
  Object.assign(new Error(error?.message ?? "Request failed"), {
    code: error?.code ?? "",
    details: error?.details ?? null,
  })

async function postJson(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  return { ok: res.ok, json }
}

class QueryBuilder implements PromiseLike<Result> {
  private request: DbRequest
  private singleRow = false

  constructor(table: string) {
    this.request = { table, action: "select" }
  }

  // On a fresh builder this is a SELECT; after insert/update/delete it asks for the written rows back
  select(columns = "*") {
    this.request.select = columns
    return this
  }

  insert(values: Record<string, unknown> | Record<string, unknown>[]) {
    this.request.action = "insert"
    this.request.values = values
    return this
  }

  update(values: Record<string, unknown>) {
    this.request.action = "update"
    this.request.values = values
    return this
  }

  delete() {
    this.request.action = "delete"
    return this
  }

  private filter(column: string, op: DbFilter["op"], value: unknown) {
    this.request.filters = [...(this.request.filters ?? []), { column, op, value }]
    return this
  }

  eq(column: string, value: unknown) {
    return this.filter(column, "eq", value)
  }

  neq(column: string, value: unknown) {
    return this.filter(column, "neq", value)
  }

  in(column: string, values: unknown[]) {
    return this.filter(column, "in", values)
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.request.order = [...(this.request.order ?? []), { column, ascending: options?.ascending ?? true }]
    return this
  }

  // Resolve to exactly one row object; zero or several rows is an error
  single() {
    this.singleRow = true
    return this
  }

  private async execute(): Promise<Result> {
    try {
      const { json } = await postJson("/api/db", this.request)
      if (json.error) return { data: null, error: toError(json.error) }
      const data = json.data ?? null
      if (!this.singleRow) return { data, error: null }
      const rows = Array.isArray(data) ? data : []
      if (rows.length !== 1) {
        return {
          data: null,
          error: toError({
            message: "JSON object requested, multiple (or no) rows returned",
            code: "not_single_row",
            details: `The result contains ${rows.length} rows`,
          }),
        }
      }
      return { data: rows[0], error: null }
    } catch (error) {
      return { data: null, error: toError({ message: error instanceof Error ? error.message : "Network error" }) }
    }
  }

  then<TResult1 = Result, TResult2 = never>(
    onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected)
  }
}

type AuthUser = { id: string; email: string }
type Credentials = { email: string; password: string; options?: unknown }

async function authAction(action: "signup" | "login", { email, password }: Credentials) {
  const { json } = await postJson(`/api/auth/${action}`, { email, password })
  if (json.error) return { data: { user: null, session: null }, error: toError(json.error) }
  return { data: { user: json.user as AuthUser, session: null }, error: null }
}

const auth = {
  async getUser(): Promise<{ data: { user: AuthUser | null }; error: DbError | null }> {
    try {
      const res = await fetch("/api/auth/user", { credentials: "same-origin", cache: "no-store" })
      const json = await res.json()
      return { data: { user: json.user ?? null }, error: null }
    } catch (error) {
      return { data: { user: null }, error: toError({ message: error instanceof Error ? error.message : "Network error" }) }
    }
  },
  signUp: (credentials: Credentials) => authAction("signup", credentials),
  signInWithPassword: (credentials: Credentials) => authAction("login", credentials),
  async signOut() {
    await postJson("/api/auth/logout")
    return { error: null }
  },
}

const client = {
  from: (table: string) => new QueryBuilder(table),
  auth,
}

export function createClient() {
  return client
}
