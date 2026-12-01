import "server-only";
import { cookies } from "next/headers";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { query, execute, type DbRow } from "@/db";
import { config } from "./config";

const SESSION_COOKIE = "bonvault_session";
const SESSION_LIFETIME_DAYS = 30;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  plan: "free" | "pro" | "family";
}

export interface WorkspaceAccess {
  id: string;
  name: string;
  type: "personal" | "household";
  role: "owner" | "admin" | "member" | "viewer";
}

function digest(value: string): string {
  return createHmac("sha256", config.SESSION_SECRET).update(value).digest("hex");
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_LIFETIME_DAYS * 86_400_000);
  await execute(
    "INSERT INTO sessions(id,user_id,token_hash,expires_at,created_at) VALUES(?,?,?,?,?)",
    [randomUUID(), userId, digest(token), expires.toISOString(), now.toISOString()]
  );
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires
  });
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) await execute("DELETE FROM sessions WHERE token_hash=?", [digest(token)]);
  cookieStore.delete(SESSION_COOKIE);
}

export async function currentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const rows = await query<AuthUser & DbRow>(
    "SELECT u.id,u.email,u.name,u.plan FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?",
    [digest(token), new Date().toISOString()]
  );
  return rows[0] ?? null;
}

export async function getWorkspaceAccess(userId: string, workspaceId: string): Promise<WorkspaceAccess | null> {
  const rows = await query<WorkspaceAccess & DbRow>(
    "SELECT w.id,w.name,w.type,m.role FROM workspaces w JOIN workspace_members m ON m.workspace_id=w.id WHERE w.id=? AND m.user_id=?",
    [workspaceId, userId]
  );
  return rows[0] ?? null;
}

export function canWrite(role: WorkspaceAccess["role"]): boolean {
  return role === "owner" || role === "admin" || role === "member";
}

export function canManage(role: WorkspaceAccess["role"]): boolean {
  return role === "owner" || role === "admin";
}

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return config.NODE_ENV !== "production";
  try {
    return new URL(origin).origin === new URL(config.APP_URL).origin;
  } catch {
    return false;
  }
}
