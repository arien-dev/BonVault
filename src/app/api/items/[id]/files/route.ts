import { NextResponse } from "next/server";
import { currentUser, getWorkspaceAccess, canWrite, isSameOrigin } from "@/lib/auth";
import { execute, query, type DbRow } from "@/db";
import { deleteFile, putFile } from "@/lib/storage";
import { validFileSignature } from "@/lib/file-validation";

export const runtime = "nodejs";
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const allowed = {
  serialPhoto: new Set(["image/jpeg", "image/png", "image/webp"]),
  manualFile: new Set(["application/pdf"])
} as const;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_FILE_SIZE + 128 * 1024) {
    return NextResponse.json({ error: "Upload must be no larger than 20 MB" }, { status: 413 });
  }
  const form = await request.formData();
  const workspaceId = form.get("workspaceId");
  const fileKind = form.get("fileKind");
  const file = form.get("file");
  if (typeof workspaceId !== "string" || (fileKind !== "serialPhoto" && fileKind !== "manualFile") || !(file instanceof File)) {
    return NextResponse.json({ error: "workspaceId, fileKind and file are required" }, { status: 400 });
  }
  if (file.size < 1 || file.size > MAX_FILE_SIZE || !allowed[fileKind].has(file.type)) {
    return NextResponse.json({ error: "Typenschildfoto: JPG, PNG oder WebP; Anleitung: PDF; jeweils maximal 20 MB" }, { status: 400 });
  }
  if (!(await validFileSignature(file))) return NextResponse.json({ error: "File content does not match its media type" }, { status: 415 });
  const access = await getWorkspaceAccess(user.id, workspaceId);
  if (!access || !canWrite(access.role)) return NextResponse.json({ error: "Workspace write access required" }, { status: 403 });
  const { id } = await context.params;
  const items = await query<DbRow & { old_key: string | null }>(
    `SELECT ${fileKind === "serialPhoto" ? "serial_photo_key" : "manual_file_key"} AS old_key
     FROM receipt_items WHERE id=? AND workspace_id=?`,
    [id, workspaceId]
  );
  if (!items[0]) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  const key = await putFile({
    workspaceId,
    filename: file.name,
    contentType: file.type,
    body: Buffer.from(await file.arrayBuffer())
  });
  const column = fileKind === "serialPhoto" ? "serial_photo_key" : "manual_file_key";
  try {
    await execute(`UPDATE receipt_items SET ${column}=? WHERE id=? AND workspace_id=?`, [key, id, workspaceId]);
  } catch (error) {
    await deleteFile(key).catch(() => undefined);
    throw error;
  }
  if (items[0].old_key) await deleteFile(items[0].old_key);
  return NextResponse.json({ key }, { status: 201 });
}
