import "server-only";
import { config } from "./config";
import { query, type DbRow } from "@/db";

export async function canCreateReceipt(userId: string): Promise<boolean> {
  if (config.DEPLOYMENT_MODE === "selfhosted") return true;
  const users = await query<DbRow & { plan: string }>("SELECT plan FROM users WHERE id=?", [userId]);
  const limit = users[0]?.plan === "family" ? 20_000 : users[0]?.plan === "pro" ? 5_000 : 100;
  const rows = await query<DbRow & { count: number }>(
    "SELECT COUNT(*) AS count FROM receipts r JOIN workspace_members m ON m.workspace_id=r.workspace_id WHERE m.user_id=?",
    [userId]
  );
  return Number(rows[0]?.count ?? 0) < limit;
}

export function requireCloudBilling(): void {
  if (config.DEPLOYMENT_MODE !== "cloud") throw new Error("Billing is only available in cloud deployments");
}
