import Link from "next/link";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { currentUser, getWorkspaceAccess, canWrite } from "@/lib/auth";
import { query, type DbRow } from "@/db";
import { AppNavigation } from "@/components/AppNavigation";
import { ItemEditor } from "@/components/ItemEditor";
import { ItemFiles } from "@/components/ItemFiles";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ workspaceId?: string }> };

export default async function ItemDetailPage({ params, searchParams }: Props) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const workspaces = await query<DbRow & { id: string; name: string }>(
    "SELECT w.id,w.name FROM workspaces w JOIN workspace_members m ON m.workspace_id=w.id WHERE m.user_id=? ORDER BY w.created_at",
    [user.id]
  );
  const workspaceId = search.workspaceId ?? workspaces[0]?.id;
  if (!workspaceId) notFound();
  const access = await getWorkspaceAccess(user.id, workspaceId);
  if (!access) notFound();
  const rows = await query<DbRow & {
    id: string; name: string; serial_number: string | null; model_number: string | null;
    consumables_note: string | null; is_insured_asset: number | boolean; serial_photo_key: string | null;
    manual_file_key: string | null; receipt_id: string; merchant_name: string | null; purchase_date: string | null;
    warranty_ends_at: string | null;
  }>(
    `SELECT i.*,r.merchant_name,r.purchase_date,r.warranty_ends_at
     FROM receipt_items i JOIN receipts r ON r.id=i.receipt_id AND r.workspace_id=i.workspace_id
     WHERE i.id=? AND i.workspace_id=?`,
    [id, workspaceId]
  );
  const item = rows[0];
  if (!item) notFound();
  return <div className="min-h-screen">
    <AppNavigation name={access.name} workspaceId={workspaceId} />
    <main className="mx-auto max-w-3xl px-5 pb-28 pt-8 sm:px-8 lg:ml-64 lg:pt-12">
      <Link href={`/receipts/${item.receipt_id}?workspaceId=${workspaceId}`} className="text-sm text-[#9298a5] hover:text-white">← Zum Beleg</Link>
      <h1 className="mb-2 mt-5 text-2xl font-semibold">{item.name}</h1>
      <p className="mb-7 text-sm text-[#9298a5]">{item.merchant_name ?? "Händler unbekannt"} · {item.purchase_date ?? "Kaufdatum unbekannt"}</p>
      <ItemEditor itemId={id} workspaceId={workspaceId} name={item.name} serialNumber={item.serial_number} modelNumber={item.model_number} consumablesNote={item.consumables_note} isInsuredAsset={Number(item.is_insured_asset) === 1 || item.is_insured_asset === true} canEdit={canWrite(access.role)} />
      {canWrite(access.role) && <ItemFiles itemId={id} workspaceId={workspaceId} />}
      <section className="mt-6 rounded-xl border border-[#282c35] bg-[#121419] p-5">
        <h2 className="mb-4 text-sm font-semibold">Unterlagen</h2>
        {item.serial_photo_key ? <Image unoptimized width={1000} height={800} src={`/api/files/${item.serial_photo_key.split("/").map(encodeURIComponent).join("/")}`} alt="Typenschild" className="mb-4 max-h-80 w-auto rounded-lg object-contain" /> : <p className="mb-3 text-sm text-[#9298a5]">Kein Foto des Typenschilds gespeichert.</p>}
        {item.manual_file_key ? <a className="text-sm text-[#82aaff] hover:text-white" href={`/api/files/${item.manual_file_key.split("/").map(encodeURIComponent).join("/")}`} target="_blank" rel="noreferrer">Bedienungsanleitung öffnen</a> : <p className="text-sm text-[#9298a5]">Keine Bedienungsanleitung gespeichert.</p>}
        {item.warranty_ends_at && <p className="mt-4 text-sm text-[#9298a5]">Gewährleistung bis {item.warranty_ends_at.slice(0, 10)}</p>}
      </section>
    </main>
  </div>;
}
