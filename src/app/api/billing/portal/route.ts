import { NextResponse } from "next/server";
import Stripe from "stripe";
import { currentUser, isSameOrigin } from "@/lib/auth";
import { config } from "@/lib/config";
import { query, type DbRow } from "@/db";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  if (config.DEPLOYMENT_MODE !== "cloud" || !config.STRIPE_SECRET_KEY) {
    return NextResponse.json({ error: "Cloud billing is not configured" }, { status: 404 });
  }
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const rows = await query<DbRow & { stripe_customer_id: string | null }>(
    "SELECT stripe_customer_id FROM users WHERE id=?",
    [user.id]
  );
  const customerId = rows[0]?.stripe_customer_id;
  if (!customerId) return NextResponse.json({ error: "No billing account exists yet" }, { status: 404 });
  const stripe = new Stripe(config.STRIPE_SECRET_KEY);
  const portal = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: `${config.APP_URL}/settings/workspace`
  });
  return NextResponse.json({ url: portal.url });
}
