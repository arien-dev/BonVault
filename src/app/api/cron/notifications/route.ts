import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import webpush from "web-push";
import { currentUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { execute, query, type DbRow } from "@/db";
import { daysRemaining, type WarrantyKind } from "@/lib/warranty";
import { isPublicHttpsUrl } from "@/lib/safe-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const deadlineFields: Array<{ key: WarrantyKind; field: string }> = [
  { key: "return", field: "return_deadline_at" },
  { key: "reversal", field: "burden_reversal_ends_at" },
  { key: "warranty", field: "warranty_ends_at" },
  { key: "manufacturer", field: "manufacturer_warranty_ends_at" }
];

async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  if (config.SMTP_URL) {
    const transporter = nodemailer.createTransport(config.SMTP_URL);
    await transporter.sendMail({ from: "BonVault <notifications@bonvault.app>", to, subject, text });
    return;
  }
  if (config.RESEND_API_KEY) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "BonVault <notifications@bonvault.app>", to, subject, text })
    });
    if (!response.ok) throw new Error(`Resend request failed (${response.status})`);
    return;
  }
  throw new Error("Email delivery is not configured");
}

async function deliver(channelType: string, configJson: string, fallbackEmail: string, text: string): Promise<void> {
  const channel = JSON.parse(configJson) as Record<string, unknown>;
  if (channelType === "email") {
    const destination = typeof channel.email === "string" ? channel.email : fallbackEmail;
    await sendEmail(destination, "BonVault: Frist läuft bald ab", text);
    return;
  }
  if (channelType === "webpush") {
    if (!config.VAPID_PUBLIC_KEY || !config.VAPID_PRIVATE_KEY) throw new Error("Web Push is not configured");
    webpush.setVapidDetails(config.VAPID_SUBJECT, config.VAPID_PUBLIC_KEY, config.VAPID_PRIVATE_KEY);
    const subscription = channel.subscription;
    if (!subscription || typeof subscription !== "object") throw new Error("Invalid Web Push subscription");
    await webpush.sendNotification(subscription as webpush.PushSubscription, JSON.stringify({
      title: "BonVault: Frist läuft bald ab",
      body: text,
      url: "/"
    }));
    return;
  }
  if (channelType === "webhook") {
    const endpoint = channel.url;
    if (typeof endpoint !== "string" || !(await isPublicHttpsUrl(endpoint))) {
      throw new Error("Webhook endpoint must resolve to a public HTTPS address");
    }
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text, text, message: text })
    });
    if (!response.ok) throw new Error(`Webhook returned status ${response.status}`);
    return;
  }
  throw new Error(`Unsupported notification channel: ${channelType}`);
}

export async function GET(request: Request) {
  const expected = `Bearer ${config.CRON_SECRET}`;
  if (request.headers.get("authorization") !== expected) {
    const user = await currentUser();
    if (!user || config.NODE_ENV === "production") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  return runNotifications();
}

export async function POST(request: Request) {
  if (request.headers.get("authorization") !== `Bearer ${config.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return runNotifications();
}

async function runNotifications() {
  const channels = await query<DbRow & {
    id: string; workspace_id: string; user_id: string | null;
    type: string; config_json: string; days_before_expiry: string;
  }>("SELECT id,workspace_id,user_id,type,config_json,days_before_expiry FROM notification_channels WHERE enabled=TRUE");
  let delivered = 0;
  const errors: string[] = [];
  for (const channel of channels) {
    const preferences = JSON.parse(channel.days_before_expiry) as unknown;
    if (!Array.isArray(preferences) || !preferences.every((day) => Number.isInteger(day) && day >= 0 && day <= 3650)) {
      errors.push(`${channel.id}: invalid reminder offsets`);
      continue;
    }
    const receipts = await query<DbRow & {
      id: string; merchant_name: string | null; purchase_date: string | null;
      return_deadline_at: string | null; burden_reversal_ends_at: string | null;
      warranty_ends_at: string | null; manufacturer_warranty_ends_at: string | null;
    }>(
      "SELECT id,merchant_name,purchase_date,return_deadline_at,burden_reversal_ends_at,warranty_ends_at,manufacturer_warranty_ends_at FROM receipts WHERE workspace_id=?",
      [channel.workspace_id]
    );
    const userRows = channel.user_id
      ? await query<DbRow & { email: string }>("SELECT email FROM users WHERE id=?", [channel.user_id])
      : [];
    const destination = userRows[0]?.email ?? "";
    for (const receipt of receipts) {
      for (const { key, field } of deadlineFields) {
        const deadline = receipt[field] as string | null;
        if (!deadline) continue;
        const days = daysRemaining(deadline);
        if (!preferences.includes(days)) continue;
        const reminderKey = `${key}:${deadline.slice(0, 10)}:${days}`;
        const inserted = await query<DbRow & { id: string }>(
          "INSERT INTO notification_logs(id,receipt_id,channel_id,trigger_type,reminder_key,sent_at) VALUES(?,?,?,?,?,?) ON CONFLICT(receipt_id,channel_id,reminder_key) DO NOTHING RETURNING id",
          [randomUUID(), receipt.id, channel.id, key, reminderKey, new Date().toISOString()]
        );
        if (!inserted.length) continue;
        const message = `${receipt.merchant_name ?? "Ein Beleg"}: ${key === "reversal" ? "Die Beweislastumkehr" : `Die ${key === "return" ? "Rückgabe-" : ""}Frist`} endet in ${days} Tagen (${deadline.slice(0, 10)}).`;
        try {
          await deliver(channel.type, channel.config_json, destination, message);
          delivered += 1;
        } catch (error) {
          await execute(
            "DELETE FROM notification_logs WHERE id=?",
            [inserted[0].id]
          );
          console.error("Notification delivery failed", error);
          errors.push(`${channel.id}/${receipt.id}: ${error instanceof Error ? error.message : "delivery failed"}`);
        }
      }
    }
  }
  return NextResponse.json({ delivered, errors }, { status: errors.length ? 207 : 200 });
}
