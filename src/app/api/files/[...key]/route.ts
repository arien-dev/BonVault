import { NextResponse } from "next/server";
import { currentUser, getWorkspaceAccess } from "@/lib/auth";
import { query, type DbRow } from "@/db";
import { getFile } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ key: string[] }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const key = (await context.params).key.join("/");
  const records = await query<DbRow & { workspace_id: string; mime_type: string }>(
    `SELECT workspace_id,mime_type FROM receipts WHERE original_file_key=? OR processed_image_key=?
     UNION ALL
     SELECT workspace_id,CASE
       WHEN manual_file_key=? THEN 'application/pdf'
       WHEN serial_photo_key LIKE '%.png' THEN 'image/png'
       WHEN serial_photo_key LIKE '%.webp' THEN 'image/webp'
       ELSE 'image/jpeg' END AS mime_type
     FROM receipt_items WHERE serial_photo_key=? OR manual_file_key=? LIMIT 1`,
    [key, key, key, key, key]
  );
  const record = records[0];
  if (!record || !(await getWorkspaceAccess(user.id, record.workspace_id))) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
  const bytes = await getFile(key);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": record.mime_type,
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
