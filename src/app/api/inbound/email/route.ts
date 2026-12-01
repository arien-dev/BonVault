import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { config } from "@/lib/config";
import { execute, query, type DbRow } from "@/db";
import { putFile } from "@/lib/storage";
import { validFileSignature } from "@/lib/file-validation";

export const runtime = "nodejs";
const attachmentSchema = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]),
  contentBase64: z.string().min(1).max(30_000_000)
});
const payloadSchema = z.object({
  token: z.string().min(16).max(200),
  attachments: z.array(attachmentSchema).min(1).max(10)
});

export async function POST(request: Request) {
  if (!config.INBOUND_EMAIL_SECRET) {
    return NextResponse.json({ error: "Inbound email is not configured" }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${config.INBOUND_EMAIL_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = payloadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid inbound email payload" }, { status: 400 });
  const workspaces = await query<DbRow & { id: string }>(
    "SELECT id FROM workspaces WHERE inbound_email_token=?",
    [parsed.data.token]
  );
  if (!workspaces[0]) return NextResponse.json({ error: "Unknown inbound address" }, { status: 404 });
  const workspaceId = workspaces[0].id;
  const accepted: string[] = [];
  for (const attachment of parsed.data.attachments) {
    const bytes = Buffer.from(attachment.contentBase64, "base64");
    if (!bytes.length || bytes.length > 20 * 1024 * 1024) continue;
    const file = new File([bytes], attachment.filename, { type: attachment.contentType });
    if (!(await validFileSignature(file))) continue;
    const id = randomUUID();
    const now = new Date().toISOString();
    const key = await putFile({
      workspaceId,
      filename: attachment.filename,
      contentType: attachment.contentType,
      body: bytes
    });
    try {
      await execute(
        "INSERT INTO receipts(id,workspace_id,merchant_name,currency,original_file_key,mime_type,ocr_status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
        [id, workspaceId, null, "EUR", key, attachment.contentType, "pending", now, now]
      );
      await execute(
        "INSERT INTO jobs(id,type,payload_json,status,attempts,run_after,created_at) VALUES(?,?,?,?,?,?,?)",
        [randomUUID(), "ocr", JSON.stringify({ receiptId: id, fileKey: key }), "queued", 0, now, now]
      );
      accepted.push(id);
    } catch (error) {
      const { deleteFile } = await import("@/lib/storage");
      await deleteFile(key).catch(() => undefined);
      throw error;
    }
  }
  if (!accepted.length) return NextResponse.json({ error: "No supported attachments were accepted" }, { status: 400 });
  return NextResponse.json({ accepted }, { status: 202 });
}
