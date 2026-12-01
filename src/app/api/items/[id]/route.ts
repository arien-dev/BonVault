import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, getWorkspaceAccess, canWrite, canManage, isSameOrigin } from "@/lib/auth";
import { query, type DbRow } from "@/db";

const updateSchema = z.object({
  workspaceId: z.string().uuid(),
  name: z.string().trim().min(1).max(200).optional(),
  serialNumber: z.string().trim().max(200).nullable().optional(),
  modelNumber: z.string().trim().max(200).nullable().optional(),
  consumablesNote: z.string().trim().max(2000).nullable().optional(),
  isInsuredAsset: z.boolean().optional()
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await context.params;
  const workspaceId = new URL(request.url).searchParams.get("workspaceId");
  if (!workspaceId) return NextResponse.json({ error: "workspaceId is required" }, { status: 400 });
  if (!(await getWorkspaceAccess(user.id, workspaceId))) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  const rows = await query<DbRow>(
    `SELECT i.*,r.merchant_name,r.purchase_date,r.warranty_ends_at,r.manufacturer_warranty_ends_at,r.original_file_key
     FROM receipt_items i JOIN receipts r ON r.id=i.receipt_id AND r.workspace_id=i.workspace_id
     WHERE i.id=? AND i.workspace_id=?`,
    [id, workspaceId]
  );
  return rows[0]
    ? NextResponse.json({ item: rows[0] })
    : NextResponse.json({ error: "Item not found" }, { status: 404 });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid item update" }, { status: 400 });
  const access = await getWorkspaceAccess(user.id, parsed.data.workspaceId);
  if (!access || !canWrite(access.role)) return NextResponse.json({ error: "Workspace write access required" }, { status: 403 });
  const { id } = await context.params;
  const fields: Array<[keyof typeof parsed.data, string]> = [
    ["name", "name"], ["serialNumber", "serial_number"], ["modelNumber", "model_number"],
    ["consumablesNote", "consumables_note"], ["isInsuredAsset", "is_insured_asset"]
  ];
  const updates = fields.filter(([key]) => parsed.data[key] !== undefined);
  if (!updates.length) return NextResponse.json({ error: "No editable fields supplied" }, { status: 400 });
  const assignments = updates.map(([, column]) => `${column}=?`).join(",");
  const values = updates.map(([key]) => parsed.data[key] as string | boolean | null);
  const result = await query<DbRow>(
    `UPDATE receipt_items SET ${assignments} WHERE id=? AND workspace_id=? RETURNING id`,
    [...values, id, parsed.data.workspaceId]
  );
  return result.length ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Item not found" }, { status: 404 });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const body = z.object({ workspaceId: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "workspaceId is required" }, { status: 400 });
  const access = await getWorkspaceAccess(user.id, body.data.workspaceId);
  if (!access || !canManage(access.role)) return NextResponse.json({ error: "Workspace admin access required" }, { status: 403 });
  const { id } = await context.params;
  const deleted = await query<DbRow>(
    "DELETE FROM receipt_items WHERE id=? AND workspace_id=? RETURNING id",
    [id, body.data.workspaceId]
  );
  return deleted.length ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Item not found" }, { status: 404 });
}
