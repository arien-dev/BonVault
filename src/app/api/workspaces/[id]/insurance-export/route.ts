import { NextResponse } from "next/server";
import JSZip from "jszip";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { currentUser, getWorkspaceAccess, canManage } from "@/lib/auth";
import { getFile } from "@/lib/storage";
import { query, type DbRow } from "@/db";

export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id: workspaceId } = await context.params;
  const access = await getWorkspaceAccess(user.id, workspaceId);
  if (!access) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  if (!canManage(access.role)) return NextResponse.json({ error: "Only workspace admins can export the inventory" }, { status: 403 });
  const rows = await query<DbRow & {
    id: string; merchant_name: string | null; purchase_date: string | null;
    total_amount_cents: number | null; currency: string; original_file_key: string;
  }>(
    "SELECT id,merchant_name,purchase_date,total_amount_cents,currency,original_file_key FROM receipts WHERE workspace_id=? ORDER BY purchase_date",
    [workspaceId]
  );
  const items = await query<DbRow & {
    name: string; serial_number: string | null; unit_price_cents: number | null;
    purchase_date: string | null; merchant_name: string | null; receipt_id: string;
  }>(
    `SELECT i.name,i.serial_number,i.unit_price_cents,r.purchase_date,r.merchant_name,i.receipt_id
     FROM receipt_items i JOIN receipts r ON r.id=i.receipt_id AND r.workspace_id=i.workspace_id
     WHERE i.workspace_id=? AND i.is_insured_asset=TRUE ORDER BY r.purchase_date`,
    [workspaceId]
  );
  const report = await PDFDocument.create();
  let page = report.addPage([841.89, 595.28]);
  const font = await report.embedFont(StandardFonts.Helvetica);
  const bold = await report.embedFont(StandardFonts.HelveticaBold);
  page.drawText("Hausrat · Inventarübersicht", { x: 42, y: 548, size: 20, font: bold, color: rgb(0.08, 0.09, 0.11) });
  page.drawText(`Workspace: ${access.name.slice(0, 90)}    Erstellt: ${new Date().toISOString().slice(0, 10)}`, {
    x: 42, y: 520, size: 9, font, color: rgb(0.4, 0.42, 0.46)
  });
  const total = rows.reduce((sum, row) => sum + (Number(row.total_amount_cents) || 0), 0);
  page.drawText(`Belegsumme: ${(total / 100).toFixed(2)} EUR   ·   Geräte/Inventar: ${items.length}`, {
    x: 42, y: 493, size: 11, font: bold, color: rgb(0.13, 0.39, 0.92)
  });
  let y = 458;
  for (const [index, item] of items.entries()) {
    if (y < 45) {
      page = report.addPage([841.89, 595.28]);
      y = 548;
    }
    const text = `${item.name.slice(0, 48)} | ${item.merchant_name ?? "Händler unbekannt"} | ${item.purchase_date ?? "Datum unbekannt"} | ${item.serial_number ?? "Keine Seriennr."} | ${item.unit_price_cents === null ? "" : `${(item.unit_price_cents / 100).toFixed(2)} EUR`}`;
    page.drawText(text, { x: 42, y, size: 8.5, font: index % 2 ? font : bold, color: rgb(0.12, 0.13, 0.15) });
    y -= 19;
  }
  if (!items.length) page.drawText("Noch keine Inventarpositionen vorhanden.", { x: 42, y: 458, size: 10, font });
  const pdfBytes = Buffer.from(await report.save());

  const archive = new JSZip();
  archive.file("Inventarliste_Hausrat.pdf", pdfBytes);
  const receiptsByKey = new Set<string>();
  for (const [index, receipt] of rows.entries()) {
    if (receiptsByKey.has(receipt.original_file_key)) continue;
    receiptsByKey.add(receipt.original_file_key);
    const bytes = await getFile(receipt.original_file_key);
    const extension = receipt.original_file_key.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "bin";
    archive.file(`Belege/${String(index + 1).padStart(3, "0")}-${receipt.id}.${extension}`, bytes);
  }
  const zip = await archive.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 }
  });
  const zipBody = new Uint8Array(zip.byteLength);
  zipBody.set(zip);
  return new Response(zipBody.buffer, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="bonvault-hausrat-export.zip"',
      "Cache-Control": "private, no-store"
    }
  });
}
