import { NextResponse } from "next/server";
import { currentUser, getWorkspaceAccess, canManage, isSameOrigin } from "@/lib/auth";
import { execute, query, type DbRow } from "@/db";
import { deleteFile } from "@/lib/storage";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const id = (await context.params).id;
  const workspaceId = new URL(request.url).searchParams.get("workspaceId");
  if (!workspaceId || !(await getWorkspaceAccess(user.id, workspaceId))) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }
  const receipt = await query<DbRow>(
    "SELECT * FROM receipts WHERE id=? AND workspace_id=?",
    [id, workspaceId]
  );
  if (!receipt[0]) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  const items = await query<DbRow>(
    "SELECT * FROM receipt_items WHERE receipt_id=? AND workspace_id=? ORDER BY name",
    [id, workspaceId]
  );
  return NextResponse.json({ receipt: receipt[0], items });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await context.params;
  const body = await request.json().catch(() => null) as { workspaceId?: unknown } | null;
  if (typeof body?.workspaceId !== "string") {
    return NextResponse.json({ error: "workspaceId is required" }, { status: 400 });
  }
  const access = await getWorkspaceAccess(user.id, body.workspaceId);
  if (!access || !canManage(access.role)) return NextResponse.json({ error: "Workspace admin access required" }, { status: 403 });
  const receipt = await query<DbRow & { original_file_key: string; processed_image_key: string | null }>(
    "SELECT original_file_key,processed_image_key FROM receipts WHERE id=? AND workspace_id=?",
    [id, body.workspaceId]
  );
  if (!receipt[0]) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  const itemFiles = await query<DbRow & { serial_photo_key: string | null; manual_file_key: string | null }>(
    "SELECT serial_photo_key,manual_file_key FROM receipt_items WHERE receipt_id=? AND workspace_id=?",
    [id, body.workspaceId]
  );
  await execute("DELETE FROM receipts WHERE id=? AND workspace_id=?", [id, body.workspaceId]);
  const keys = new Set([
    receipt[0].original_file_key,
    receipt[0].processed_image_key,
    ...itemFiles.flatMap((item) => [item.serial_photo_key, item.manual_file_key])
  ].filter((key): key is string => key !== null));
  const results = await Promise.allSettled([...keys].map(deleteFile));
  const cleanupFailed = results.some((result) => result.status === "rejected");
  if (cleanupFailed) console.error("One or more receipt files could not be removed from object storage", id);
  return NextResponse.json({ ok: true, cleanupPending: cleanupFailed });
}
