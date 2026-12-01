import { NextResponse } from "next/server";
import { compare } from "bcryptjs";
import { z } from "zod";
import { createSession, isSameOrigin } from "@/lib/auth";
import { query, type DbRow } from "@/db";

const loginSchema = z.object({ email: z.email().max(254), password: z.string().min(1).max(128) });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Email or password is invalid" }, { status: 400 });
  const rows = await query<DbRow & { id: string; email: string; name: string; password_hash: string | null }>(
    "SELECT id,email,name,password_hash FROM users WHERE email=?",
    [parsed.data.email.trim().toLowerCase()]
  );
  const user = rows[0];
  if (!user?.password_hash || !(await compare(parsed.data.password, user.password_hash))) {
    return NextResponse.json({ error: "Email or password is invalid" }, { status: 401 });
  }
  await createSession(user.id);
  return NextResponse.json({ user: { id: user.id, email: user.email, name: user.name } });
}
