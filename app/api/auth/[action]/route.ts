import { NextResponse, type NextRequest } from "next/server"
import { createSession, destroySession, getSessionUser, hashPassword, verifyPassword } from "@/lib/server/auth"
import { pool } from "@/lib/server/db"

const errorResponse = (message: string, status: number) => NextResponse.json({ error: { message } }, { status })

export async function GET(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  if (action !== "user") return errorResponse("Not found", 404)
  return NextResponse.json({ user: await getSessionUser(request) })
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params

  if (action === "logout") {
    const response = NextResponse.json({ ok: true })
    await destroySession(response, request)
    return response
  }

  if (action !== "signup" && action !== "login") return errorResponse("Not found", 404)

  const body = await request.json().catch(() => null)
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : ""
  const password = typeof body?.password === "string" ? body.password : ""
  if (!email || !password) return errorResponse("Email and password are required", 400)

  if (action === "signup") {
    if (password.length < 6) return errorResponse("Password must be at least 6 characters", 400)
    const { rows } = await pool.query<{ id: string; email: string }>(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING id, email",
      [email, await hashPassword(password)],
    )
    if (!rows[0]) return errorResponse("A user with this email already exists", 409)
    const response = NextResponse.json({ user: rows[0] })
    await createSession(response, request, rows[0].id)
    return response
  }

  const { rows } = await pool.query<{ id: string; email: string; password_hash: string }>(
    "SELECT id, email, password_hash FROM users WHERE email = $1",
    [email],
  )
  const user = rows[0]
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return errorResponse("Invalid login credentials", 401)
  }
  const response = NextResponse.json({ user: { id: user.id, email: user.email } })
  await createSession(response, request, user.id)
  return response
}
