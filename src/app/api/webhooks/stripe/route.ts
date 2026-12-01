import { NextResponse } from "next/server";
import Stripe from "stripe";
import { config } from "@/lib/config";
import { execute, query, type DbRow } from "@/db";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (config.DEPLOYMENT_MODE !== "cloud" || !config.STRIPE_SECRET_KEY || !config.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Billing webhook is not enabled" }, { status: 404 });
  }
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing Stripe signature" }, { status: 400 });
  const stripe = new Stripe(config.STRIPE_SECRET_KEY);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), signature, config.STRIPE_WEBHOOK_SECRET);
  } catch {
    return NextResponse.json({ error: "Invalid Stripe signature" }, { status: 400 });
  }
  if (event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted") {
    const subscription = event.data.object;
    const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
    const priceId = subscription.items.data[0]?.price.id;
    const plan = event.type === "customer.subscription.deleted"
      ? "free"
      : priceId === config.STRIPE_FAMILY_PRICE_ID
        ? "family"
        : priceId === config.STRIPE_PRO_PRICE_ID
          ? "pro"
          : null;
    if (!plan) return NextResponse.json({ error: "Unknown Stripe price mapping" }, { status: 400 });
    const users = await query<DbRow & { id: string }>("SELECT id FROM users WHERE stripe_customer_id=?", [customerId]);
    if (users[0]) {
      await execute("UPDATE users SET plan=? WHERE id=?", [plan, users[0].id]);
    }
  }
  return NextResponse.json({ received: true });
}
