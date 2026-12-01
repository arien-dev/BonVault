import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, getWorkspaceAccess, canManage, isSameOrigin } from "@/lib/auth";
import { execute, query, type DbRow } from "@/db";

const roleSchema = z.object({ role: z.enum(["admin", "member", "viewer"]) });

export async function PATCH(request: Request, context: { params: Promise<{ id: string; userId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const actor = await currentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id: workspaceId, userId } = await context.params;
  const access = await getWorkspaceAccess(actor.id, workspaceId);
  if (!access || !canManage(access.role)) return NextResponse.json({ error: "Workspace admin access required" }, { status: 403 });
  const parsed = roleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid member role" }, { status: 400 });
  if (access.role !== "owner" && parsed.data.role === "admin") {
    return NextResponse.json({ error: "Only the owner can appoint admins" }, { status: 403 });
  }
  const target = await query<DbRow & { role: string }>(
    "SELECT role FROM workspace_members WHERE workspace_id=? AND user_id=?",
    [workspaceId, userId]
  );
  if (!target[0] || target[0].role === "owner") return NextResponse.json({ error: "Member not found or cannot be changed" }, { status: 404 });
  await execute("UPDATE workspace_members SET role=? WHERE workspace_id=? AND user_id=?", [parsed.data.role, workspaceId, userId]);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string; userId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const actor = await currentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id: workspaceId, userId } = await context.params;
  const access = await getWorkspaceAccess(actor.id, workspaceId);
  if (!access || !canManage(access.role)) return NextResponse.json({ error: "Workspace admin access required" }, { status: 403 });
  const target = await query<DbRow & { role: string }>(
    "SELECT role FROM workspace_members WHERE workspace_id=? AND user_id=?",
    [workspaceId, userId]
  );
  if (!target[0] || target[0].role === "owner") return NextResponse.json({ error: "Member not found or cannot be removed" }, { status: 404 });
  if (access.role !== "owner" && target[0].role === "admin") {
    return NextResponse.json({ error: "Only the owner can remove an admin" }, { status: 403 });
  }
  await execute("DELETE FROM workspace_members WHERE workspace_id=? AND user_id=?", [workspaceId, userId]);
  return NextResponse.json({ ok: true });
}
