import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { z } from "zod";
import { currentUser, getWorkspaceAccess } from "@/lib/auth";
import { query, type DbRow } from "@/db";
import { config } from "@/lib/config";
import { daysRemaining } from "@/lib/warranty";

const requestSchema = z.object({
  workspaceId: z.string().uuid(),
  itemId: z.string().uuid()
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id: receiptId } = await context.params;
  const body = requestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "workspaceId and itemId are required" }, { status: 400 });
  const access = await getWorkspaceAccess(user.id, body.data.workspaceId);
  if (!access || (access.role !== "owner" && access.role !== "admin" && access.role !== "member")) {
    return NextResponse.json({ error: "Workspace access denied" }, { status: 403 });
  }
  const rows = await query<DbRow & {
    item_name: string; serial_number: string | null; merchant_name: string | null;
    purchase_date: string | null; warranty_ends_at: string | null;
    manufacturer_warranty_ends_at: string | null; currency: string;
  }>(
    `SELECT i.name AS item_name,i.serial_number,r.merchant_name,r.purchase_date,r.warranty_ends_at,r.manufacturer_warranty_ends_at,r.currency
     FROM receipt_items i JOIN receipts r ON r.id=i.receipt_id AND r.workspace_id=i.workspace_id
     WHERE r.id=? AND r.workspace_id=? AND i.id=?`,
    [receiptId, body.data.workspaceId, body.data.itemId]
  );
  const item = rows[0];
  if (!item) return NextResponse.json({ error: "Receipt item not found" }, { status: 404 });

  const now = new Date();
  const certificateFields = {
    receiptId,
    itemId: body.data.itemId,
    itemName: item.item_name,
    serialNumber: item.serial_number ?? "",
    merchantName: item.merchant_name ?? "",
    purchaseDate: item.purchase_date ?? "",
    warrantyEndsAt: item.warranty_ends_at ?? "",
    manufacturerWarrantyEndsAt: item.manufacturer_warranty_ends_at ?? ""
  };
  const digest = createHmac("sha256", config.SESSION_SECRET)
    .update(JSON.stringify(certificateFields))
    .digest("hex");
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  page.drawText("BONVAULT · GARANTIE-NACHWEIS", { x: 52, y: 770, size: 12, font: bold, color: rgb(0.13, 0.39, 0.92) });
  page.drawText("Kaufnachweis für den Weiterverkauf", { x: 52, y: 725, size: 22, font: bold, color: rgb(0.08, 0.09, 0.11) });
  const fields: Array<[string, string]> = [
    ["Artikel", item.item_name],
    ["Seriennummer", item.serial_number ?? "Nicht hinterlegt"],
    ["Händler", item.merchant_name ?? "Nicht erkannt"],
    ["Kaufdatum", item.purchase_date ?? "Nicht hinterlegt"],
    ["Gewährleistung", remainingTerm(item.warranty_ends_at, now)],
    ["Herstellergarantie", remainingTerm(item.manufacturer_warranty_ends_at, now)]
  ];
  let y = 665;
  for (const [label, value] of fields) {
    page.drawText(label.toUpperCase(), { x: 52, y, size: 9, font: bold, color: rgb(0.42, 0.44, 0.49) });
    page.drawText(value.replace(/[^\x20-\x7E\u00A0-\u024F]/g, "?").slice(0, 100), { x: 52, y: y - 22, size: 14, font, color: rgb(0.08, 0.09, 0.11) });
    y -= 70;
  }
  page.drawText("Andere Artikel, Zahlungsdaten und persönliche Angaben wurden nicht übernommen.", {
    x: 52, y: 175, size: 9, font, color: rgb(0.38, 0.4, 0.44), maxWidth: 480
  });
  page.drawText(`Verifizierungs-Hash HMAC-SHA256: ${digest}`, { x: 52, y: 130, size: 8, font, color: rgb(0.38, 0.4, 0.44) });
  const verificationUrl = `${config.APP_URL}/api/certificates/verify?receiptId=${receiptId}&itemId=${body.data.itemId}&hash=${digest}`;
  page.drawText(`Prüfen: ${verificationUrl}`, { x: 52, y: 114, size: 6.5, font, color: rgb(0.38, 0.4, 0.44), maxWidth: 480 });
  page.drawText(`Erstellt am ${now.toISOString().slice(0, 10)} · ${item.currency}`, { x: 52, y: 105, size: 8, font, color: rgb(0.38, 0.4, 0.44) });
  const bytes = await pdf.save();
  const bodyBytes = new Uint8Array(bytes.byteLength);
  bodyBytes.set(bytes);
  return new Response(bodyBytes.buffer, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="bonvault-garantienachweis.pdf"`,
      "Cache-Control": "private, no-store"
    }
  });
}

function remainingTerm(deadline: string | null, now: Date): string {
  if (!deadline) return "Nicht hinterlegt";
  const days = daysRemaining(deadline, now);
  return `${deadline.slice(0, 10)} · ${days < 0 ? "abgelaufen" : `${days} Tage verbleibend`}`;
}
