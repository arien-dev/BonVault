import { NextResponse } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { currentUser, isSameOrigin } from "@/lib/auth";
import { execute, query, type DbRow } from "@/db";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const workspaces = await query<DbRow>(
    `SELECT w.id,w.name,w.type,m.role FROM workspaces w
     JOIN workspace_members m ON m.workspace_id=w.id
     WHERE m.user_id=? ORDER BY w.created_at`,
    [user.id]
  );
  return NextResponse.json({ workspaces });
}

const createSchema = z.object({ name: z.string().trim().min(1).max(100) });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Workspace name is required" }, { status: 400 });
  const id = randomUUID();
  const now = new Date().toISOString();
  await execute("INSERT INTO workspaces(id,name,type,inbound_email_token,created_at) VALUES(?,?,?,?,?)", [
    id, parsed.data.name, "household", randomBytes(24).toString("hex"), now
  ]);
  await execute("INSERT INTO workspace_members(workspace_id,user_id,role,joined_at) VALUES(?,?,?,?)", [
    id, user.id, "owner", now
  ]);
  return NextResponse.json({ id, name: parsed.data.name, type: "household", role: "owner" }, { status: 201 });
}
