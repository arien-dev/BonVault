import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { query, type DbRow } from "@/db";
import { ReceiptScanner } from "@/components/ReceiptScanner";
import { AppNavigation } from "@/components/AppNavigation";

export default async function NewReceiptPage({ searchParams }: { searchParams: Promise<{ workspaceId?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const workspaces = await query<DbRow & { id: string; name: string }>(
    "SELECT w.id,w.name FROM workspaces w JOIN workspace_members m ON m.workspace_id=w.id WHERE m.user_id=? ORDER BY w.created_at",
    [user.id]
  );
  const requested = await searchParams;
  const workspace = workspaces.find((entry) => entry.id === requested.workspaceId) ?? workspaces[0];
  if (!workspace) redirect("/login");
  return <div className="min-h-screen">
    <AppNavigation name={workspace.name} workspaceId={workspace.id} />
    <main className="mx-auto max-w-3xl px-5 pb-28 pt-8 sm:px-8 lg:ml-64 lg:pt-12">
      <Link href={`/?workspaceId=${workspace.id}`} className="text-sm text-[#9298a5] hover:text-white">← Zur Übersicht</Link>
      <h1 className="mb-7 mt-5 text-2xl font-semibold tracking-tight">Neuen Beleg erfassen</h1>
      <ReceiptScanner workspaceId={workspace.id} />
    </main>
  </div>;
}
