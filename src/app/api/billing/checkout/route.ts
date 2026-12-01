import { NextResponse } from "next/server";
import Stripe from "stripe";
import { currentUser, isSameOrigin } from "@/lib/auth";
import { config } from "@/lib/config";
import { execute, query, type DbRow } from "@/db";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  if (config.DEPLOYMENT_MODE !== "cloud" || !config.STRIPE_SECRET_KEY) {
    return NextResponse.json({ error: "Cloud billing is not configured" }, { status: 404 });
  }
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const input = await request.json().catch(() => null) as { plan?: unknown } | null;
  const plan = input?.plan === "family" ? "family" : input?.plan === "pro" ? "pro" : null;
  if (!plan) return NextResponse.json({ error: "Choose the pro or family plan" }, { status: 400 });
  const price = plan === "pro" ? config.STRIPE_PRO_PRICE_ID : config.STRIPE_FAMILY_PRICE_ID;
  if (!price) return NextResponse.json({ error: "The selected plan has no Stripe price configured" }, { status: 503 });
  const stripe = new Stripe(config.STRIPE_SECRET_KEY);
  const records = await query<DbRow & { stripe_customer_id: string | null }>(
    "SELECT stripe_customer_id FROM users WHERE id=?",
    [user.id]
  );
  let customerId = records[0]?.stripe_customer_id ?? null;
  if (!customerId) {
    const customer = await stripe.customers.create({ email: user.email, name: user.name, metadata: { userId: user.id } });
    customerId = customer.id;
    await execute("UPDATE users SET stripe_customer_id=? WHERE id=?", [customerId, user.id]);
  }
  const checkout = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price, quantity: 1 }],
    success_url: `${config.APP_URL}/settings/workspace?billing=success`,
    cancel_url: `${config.APP_URL}/settings/workspace?billing=cancelled`,
    client_reference_id: user.id,
    metadata: { userId: user.id, plan }
  });
  return NextResponse.json({ url: checkout.url });
}
