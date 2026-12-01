import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { currentUser, isSameOrigin } from "@/lib/auth";
import { execute, query, type DbRow } from "@/db";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const input = z.object({ token: z.string().min(16).max(200) }).safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json({ error: "Invalid invitation token" }, { status: 400 });
  const tokenHash = createHash("sha256").update(input.data.token).digest("hex");
  const invitations = await query<DbRow & {
    id: string; workspace_id: string; email: string; role: string; expires_at: string;
  }>(
    "SELECT id,workspace_id,email,role,expires_at FROM workspace_invitations WHERE token_hash=?",
    [tokenHash]
  );
  const invitation = invitations[0];
  if (!invitation || invitation.expires_at <= new Date().toISOString()) {
    return NextResponse.json({ error: "Invitation is invalid or expired" }, { status: 404 });
  }
  if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
    return NextResponse.json({ error: "Invitation was sent to another email address" }, { status: 403 });
  }
  await execute(
    "INSERT INTO workspace_members(workspace_id,user_id,role,joined_at) VALUES(?,?,?,?) ON CONFLICT(workspace_id,user_id) DO NOTHING",
    [invitation.workspace_id, user.id, invitation.role, new Date().toISOString()]
  );
  await execute("DELETE FROM workspace_invitations WHERE id=?", [invitation.id]);
  return NextResponse.json({ workspaceId: invitation.workspace_id });
}
