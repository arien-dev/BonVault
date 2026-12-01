import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { randomUUID, randomBytes } from "node:crypto";
import { z } from "zod";
import { createSession, isSameOrigin } from "@/lib/auth";
import { execute, query, type DbRow } from "@/db";

const registerSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(12).max(128),
  name: z.string().trim().min(1).max(100)
});

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const parsed = registerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const email = parsed.data.email.trim().toLowerCase();
  const exists = await query<DbRow>("SELECT id FROM users WHERE email=?", [email]);
  if (exists.length) return NextResponse.json({ error: "Email is already registered" }, { status: 409 });

  const userId = randomUUID();
  const workspaceId = randomUUID();
  const now = new Date().toISOString();
  try {
    await execute(
      "INSERT INTO users(id,email,password_hash,name,plan,created_at) VALUES(?,?,?,?,?,?)",
      [userId, email, await hash(parsed.data.password, 12), parsed.data.name.trim(), "free", now]
    );
    await execute(
      "INSERT INTO workspaces(id,name,type,inbound_email_token,created_at) VALUES(?,?,?,?,?)",
      [workspaceId, `${parsed.data.name.trim()}'s Vault`, "personal", randomBytes(24).toString("hex"), now]
    );
    await execute(
      "INSERT INTO workspace_members(workspace_id,user_id,role,joined_at) VALUES(?,?,?,?)",
      [workspaceId, userId, "owner", now]
    );
    await createSession(userId);
  } catch (error) {
    await execute("DELETE FROM workspaces WHERE id=?", [workspaceId]).catch(() => undefined);
    await execute("DELETE FROM users WHERE id=?", [userId]).catch(() => undefined);
    throw error;
  }
  return NextResponse.json({ user: { id: userId, email, name: parsed.data.name.trim() } }, { status: 201 });
}
