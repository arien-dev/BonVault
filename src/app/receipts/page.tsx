import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { query, type DbRow } from "@/db";
import { AppNavigation } from "@/components/AppNavigation";
import { ReceiptSearch } from "@/components/ReceiptSearch";

export default async function ReceiptsPage({ searchParams }: { searchParams: Promise<{ workspaceId?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const workspaces = await query<DbRow & { id: string; name: string }>(
    "SELECT w.id,w.name FROM workspaces w JOIN workspace_members m ON m.workspace_id=w.id WHERE m.user_id=? ORDER BY w.created_at",
    [user.id]
  );
  const requested = await searchParams;
  const workspace = workspaces.find((entry) => entry.id === requested.workspaceId) ?? workspaces[0];
  if (!workspace) redirect("/login");
  const receipts = await query<DbRow & {
    id: string; merchant_name: string | null; purchase_date: string | null;
    total_amount_cents: number | null; currency: string; ocr_status: string;
  }>(
    "SELECT id,merchant_name,purchase_date,total_amount_cents,currency,ocr_status FROM receipts WHERE workspace_id=? ORDER BY COALESCE(purchase_date,created_at) DESC",
    [workspace.id]
  );
  const initial = receipts.map((receipt) => ({
    id: receipt.id,
    merchant_name: receipt.merchant_name,
    purchase_date: receipt.purchase_date,
    total_amount_cents: receipt.total_amount_cents,
    currency: receipt.currency,
    ocr_status: receipt.ocr_status
  }));
  return <div className="min-h-screen">
    <AppNavigation name={workspace.name} workspaceId={workspace.id} />
    <main className="mx-auto max-w-5xl px-5 pb-28 pt-8 sm:px-8 lg:ml-64 lg:px-12 lg:pt-12">
      <h1 className="mb-2 text-2xl font-semibold">Belege</h1>
      <p className="mb-7 text-sm text-[#9298a5]">{receipts.length} gespeicherte Dokumente</p>
      <ReceiptSearch workspaceId={workspace.id} initial={initial} />
    </main>
  </div>;
}
