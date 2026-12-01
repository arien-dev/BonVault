import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { currentUser, getWorkspaceAccess, canWrite, isSameOrigin } from "@/lib/auth";
import { execute, query, type DbRow } from "@/db";
import { putFile } from "@/lib/storage";
import { getDeadlines } from "@/lib/warranty";
import { canCreateReceipt } from "@/lib/billing";
import { validFileSignature } from "@/lib/file-validation";

export const runtime = "nodejs";
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const url = new URL(request.url);
  const workspaceId = url.searchParams.get("workspaceId");
  if (!workspaceId) return NextResponse.json({ error: "workspaceId is required" }, { status: 400 });
  const access = await getWorkspaceAccess(user.id, workspaceId);
  if (!access) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  const search = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const params: (string | number)[] = [workspaceId];
  let filter = "";
  if (search) {
    const term = `%${search.toLocaleLowerCase()}%`;
    filter = ` AND (LOWER(COALESCE(r.merchant_name,'')) LIKE ? OR LOWER(COALESCE(r.ocr_raw_text,'')) LIKE ? OR LOWER(COALESCE(r.category,'')) LIKE ? OR LOWER(COALESCE(r.tags,'')) LIKE ? OR EXISTS (SELECT 1 FROM receipt_items i WHERE i.receipt_id=r.id AND (LOWER(i.name) LIKE ? OR LOWER(COALESCE(i.serial_number,'')) LIKE ?)))`;
    params.push(term, term, term, term, term, term);
  }
  const rows = await query<DbRow>(
    `SELECT r.id,r.workspace_id,r.merchant_name,r.purchase_date,r.total_amount_cents,r.currency,r.mime_type,r.ocr_status,r.ocr_confidence,r.return_deadline_at,r.warranty_ends_at,r.burden_reversal_ends_at,r.manufacturer_warranty_ends_at,r.category,r.tags,r.notes,r.created_at FROM receipts r WHERE r.workspace_id=?${filter} ORDER BY COALESCE(r.purchase_date,r.created_at) DESC LIMIT 100`,
    params
  );
  return NextResponse.json({ receipts: rows });
}

const uploadSchema = z.object({
  workspaceId: z.string().uuid(),
  merchantName: z.string().trim().max(200).optional(),
  purchaseDate: z.iso.date().optional(),
  returnDays: z.coerce.number().int().min(0).max(365).optional(),
  manufacturerWarrantyMonths: z.coerce.number().int().min(1).max(1200).optional()
});

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_FILE_SIZE + 128 * 1024) {
    return NextResponse.json({ error: "Upload must be no larger than 20 MB" }, { status: 413 });
  }
  const form = await request.formData();
  const parsed = uploadSchema.safeParse({
    workspaceId: form.get("workspaceId"),
    merchantName: form.get("merchantName") || undefined,
    purchaseDate: form.get("purchaseDate") || undefined,
    returnDays: form.get("returnDays") || undefined,
    manufacturerWarrantyMonths: form.get("manufacturerWarrantyMonths") || undefined
  });
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  const access = await getWorkspaceAccess(user.id, parsed.data.workspaceId);
  if (!access) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  if (!canWrite(access.role)) return NextResponse.json({ error: "Read-only workspace access" }, { status: 403 });
  if (!(await canCreateReceipt(user.id))) return NextResponse.json({ error: "Your plan has reached its receipt limit" }, { status: 402 });
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "A receipt file is required" }, { status: 400 });
  if (file.size < 1 || file.size > MAX_FILE_SIZE || !allowedTypes.has(file.type)) {
    return NextResponse.json({ error: "Upload must be a JPG, PNG, WebP or PDF up to 20 MB" }, { status: 413 });
  }
  if (!(await validFileSignature(file))) return NextResponse.json({ error: "File content does not match its media type" }, { status: 415 });

  const id = randomUUID();
  const now = new Date();
  const purchaseDate = parsed.data.purchaseDate ? new Date(`${parsed.data.purchaseDate}T00:00:00.000Z`) : null;
  const deadlines = purchaseDate ? getDeadlines(purchaseDate, {
    returnDays: parsed.data.returnDays,
    manufacturerWarrantyMonths: parsed.data.manufacturerWarrantyMonths
  }) : null;
  const key = await putFile({
    workspaceId: access.id,
    filename: file.name,
    contentType: file.type,
    body: Buffer.from(await file.arrayBuffer())
  });
  try {
    await execute(
      `INSERT INTO receipts(id,workspace_id,uploaded_by_user_id,merchant_name,purchase_date,currency,original_file_key,mime_type,ocr_status,return_deadline_at,warranty_ends_at,burden_reversal_ends_at,manufacturer_warranty_ends_at,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id, access.id, user.id, parsed.data.merchantName ?? null, parsed.data.purchaseDate ?? null,
        "EUR", key, file.type, "pending",
        deadlines?.return?.toISOString() ?? null, deadlines?.warranty?.toISOString() ?? null,
        deadlines?.reversal?.toISOString() ?? null, deadlines?.manufacturer?.toISOString() ?? null,
        now.toISOString(), now.toISOString()
      ]
    );
    await execute(
      "INSERT INTO jobs(id,type,payload_json,status,attempts,run_after,created_at) VALUES(?,?,?,?,?,?,?)",
      [randomUUID(), "ocr", JSON.stringify({
        receiptId: id,
        fileKey: key,
        returnDays: parsed.data.returnDays,
        manufacturerWarrantyMonths: parsed.data.manufacturerWarrantyMonths
      }), "queued", 0, now.toISOString(), now.toISOString()]
    );
  } catch (error) {
    await execute("DELETE FROM receipts WHERE id=?", [id]).catch(() => undefined);
    const { deleteFile } = await import("@/lib/storage");
    await deleteFile(key).catch(() => undefined);
    throw error;
  }
  return NextResponse.json({ id, ocrStatus: "pending" }, { status: 201 });
}
