import { NextResponse } from "next/server";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { currentUser, getWorkspaceAccess, canManage, isSameOrigin } from "@/lib/auth";
import { execute, query, type DbRow } from "@/db";
import { config } from "@/lib/config";

const inviteSchema = z.object({
  email: z.email().max(254),
  role: z.enum(["admin", "member", "viewer"]).default("member")
});

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await context.params;
  const access = await getWorkspaceAccess(user.id, id);
  if (!access || !canManage(access.role)) return NextResponse.json({ error: "Workspace admin access required" }, { status: 403 });
  const rows = await query<DbRow>(
    "SELECT id,email,role,expires_at,created_at FROM workspace_invitations WHERE workspace_id=? AND expires_at>?",
    [id, new Date().toISOString()]
  );
  return NextResponse.json({ invitations: rows });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id: workspaceId } = await context.params;
  const access = await getWorkspaceAccess(user.id, workspaceId);
  if (!access || !canManage(access.role)) return NextResponse.json({ error: "Workspace admin access required" }, { status: 403 });
  const parsed = inviteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid invitation" }, { status: 400 });
  if (access.role !== "owner" && parsed.data.role === "admin") {
    return NextResponse.json({ error: "Only the owner can invite an admin" }, { status: 403 });
  }
  const email = parsed.data.email.toLowerCase();
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 86_400_000);
  await execute(
    "INSERT INTO workspace_invitations(id,workspace_id,email,role,token_hash,expires_at,created_at) VALUES(?,?,?,?,?,?,?)",
    [randomUUID(), workspaceId, email, parsed.data.role, createHash("sha256").update(token).digest("hex"), expiresAt.toISOString(), now.toISOString()]
  );
  return NextResponse.json({
    inviteUrl: `${config.APP_URL}/invite/${token}`,
    email,
    role: parsed.data.role,
    expiresAt: expiresAt.toISOString()
  }, { status: 201 });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id: workspaceId } = await context.params;
  const access = await getWorkspaceAccess(user.id, workspaceId);
  if (!access || !canManage(access.role)) return NextResponse.json({ error: "Workspace admin access required" }, { status: 403 });
  const body = z.object({ invitationId: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "invitationId is required" }, { status: 400 });
  await execute("DELETE FROM workspace_invitations WHERE id=? AND workspace_id=?", [body.data.invitationId, workspaceId]);
  return NextResponse.json({ ok: true });
}
