import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { query, type DbRow } from "@/db";
import { config } from "@/lib/config";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const input = z.object({
    receiptId: z.string().uuid(),
    itemId: z.string().uuid(),
    hash: z.string().regex(/^[a-f0-9]{64}$/)
  }).safeParse({
    receiptId: params.get("receiptId"),
    itemId: params.get("itemId"),
    hash: params.get("hash")
  });
  if (!input.success) return NextResponse.json({ valid: false }, { status: 400 });
  const rows = await query<DbRow & {
    name: string; serial_number: string | null; merchant_name: string | null;
    purchase_date: string | null; warranty_ends_at: string | null;
    manufacturer_warranty_ends_at: string | null; id: string; receipt_id: string;
  }>(
    `SELECT i.id,i.receipt_id,i.name,i.serial_number,r.merchant_name,r.purchase_date,
      r.warranty_ends_at,r.manufacturer_warranty_ends_at
     FROM receipt_items i JOIN receipts r ON r.id=i.receipt_id AND r.workspace_id=i.workspace_id
     WHERE r.id=? AND i.id=?`,
    [input.data.receiptId, input.data.itemId]
  );
  const item = rows[0];
  if (!item) return NextResponse.json({ valid: false }, { status: 404 });
  const expected = createHmac("sha256", config.SESSION_SECRET).update(JSON.stringify({
    receiptId: item.receipt_id,
    itemId: item.id,
    itemName: item.name,
    serialNumber: item.serial_number ?? "",
    merchantName: item.merchant_name ?? "",
    purchaseDate: item.purchase_date ?? "",
    warrantyEndsAt: item.warranty_ends_at ?? "",
    manufacturerWarrantyEndsAt: item.manufacturer_warranty_ends_at ?? ""
  })).digest();
  const actual = Buffer.from(input.data.hash, "hex");
  const valid = actual.length === expected.length && timingSafeEqual(actual, expected);
  return NextResponse.json({ valid }, { status: valid ? 200 : 400 });
}
