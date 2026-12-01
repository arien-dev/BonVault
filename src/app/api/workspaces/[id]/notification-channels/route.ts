import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { currentUser, getWorkspaceAccess, canManage, isSameOrigin } from "@/lib/auth";
import { execute, query, type DbRow } from "@/db";
import { isPublicHttpsUrl } from "@/lib/safe-url";

const subscriptionSchema = z.object({
  endpoint: z.url().max(2048),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ p256dh: z.string().min(1).max(512), auth: z.string().min(1).max(256) })
});
const channelSchema = z.object({
  type: z.enum(["email", "webpush", "webhook"]),
  email: z.email().max(254).optional(),
  url: z.url().max(2048).optional(),
  subscription: subscriptionSchema.optional(),
  daysBeforeExpiry: z.array(z.number().int().min(0).max(3650)).max(20).default([30, 7, 1])
});

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await context.params;
  const access = await getWorkspaceAccess(user.id, id);
  if (!access || !canManage(access.role)) return NextResponse.json({ error: "Workspace admin access required" }, { status: 403 });
  const channels = await query<DbRow & { id: string; type: string; days_before_expiry: string; enabled: boolean }>(
    "SELECT id,type,days_before_expiry,enabled FROM notification_channels WHERE workspace_id=? AND user_id=?",
    [id, user.id]
  );
  return NextResponse.json({ channels });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id: workspaceId } = await context.params;
  const access = await getWorkspaceAccess(user.id, workspaceId);
  if (!access || !canManage(access.role)) return NextResponse.json({ error: "Workspace admin access required" }, { status: 403 });
  const parsed = channelSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid notification channel" }, { status: 400 });
  const input = parsed.data;
  let settings: Record<string, unknown>;
  if (input.type === "email") {
    if (!input.email) return NextResponse.json({ error: "An email destination is required" }, { status: 400 });
    settings = { email: input.email.toLowerCase() };
  } else if (input.type === "webhook") {
    if (!(await isPublicHttpsUrl(input.url))) return NextResponse.json({ error: "Webhook must be a public HTTPS URL" }, { status: 400 });
    settings = { url: input.url };
  } else {
    if (!input.subscription) return NextResponse.json({ error: "A Web Push subscription is required" }, { status: 400 });
    settings = { subscription: input.subscription };
  }
  const now = new Date().toISOString();
  const id = randomUUID();
  await execute(
    "INSERT INTO notification_channels(id,workspace_id,user_id,type,config_json,days_before_expiry,enabled) VALUES(?,?,?,?,?,?,TRUE)",
    [id, workspaceId, user.id, input.type, JSON.stringify(settings), JSON.stringify([...new Set(input.daysBeforeExpiry)])]
  );
  return NextResponse.json({ id, type: input.type, enabled: true, createdAt: now }, { status: 201 });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id: workspaceId } = await context.params;
  const access = await getWorkspaceAccess(user.id, workspaceId);
  if (!access || !canManage(access.role)) return NextResponse.json({ error: "Workspace admin access required" }, { status: 403 });
  const body = z.object({ channelId: z.string().uuid() }).safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "channelId is required" }, { status: 400 });
  await execute("DELETE FROM notification_channels WHERE id=? AND workspace_id=?", [body.data.channelId, workspaceId]);
  return NextResponse.json({ ok: true });
}
