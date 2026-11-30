import "server-only"
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto"
import { promisify } from "node:util"
import type { NextRequest, NextResponse } from "next/server"
import { pool } from "@/lib/server/db"

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>

export const SESSION_COOKIE = "ph_session"
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000

export type SessionUser = { id: string; email: string }

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await scryptAsync(password, salt, 64)
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = stored.split(":")
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false
  const expected = Buffer.from(hashHex, "hex")
  const actual = await scryptAsync(password, Buffer.from(saltHex, "hex"), expected.length)
  return timingSafeEqual(actual, expected)
}

// Only a hash of the session token is stored, so a database leak doesn't leak live sessions
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex")

export async function createSession(response: NextResponse, request: NextRequest, userId: string) {
  const token = randomBytes(32).toString("base64url")
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS)
  await pool.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [
    hashToken(token),
    userId,
    expiresAt,
  ])
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.headers.get("x-forwarded-proto") === "https" || request.nextUrl.protocol === "https:",
    path: "/",
    expires: expiresAt,
  })
}

export async function getSessionUser(request: NextRequest): Promise<SessionUser | null> {
  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (!token) return null
  const { rows } = await pool.query<SessionUser>(
    `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [hashToken(token)],
  )
  return rows[0] ?? null
}

export async function destroySession(response: NextResponse, request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (token) await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)])
  response.cookies.delete(SESSION_COOKIE)
}
