import Link from "next/link";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { currentUser, getWorkspaceAccess, canManage } from "@/lib/auth";
import { query, type DbRow } from "@/db";
import { AppNavigation } from "@/components/AppNavigation";
import { ReceiptActions } from "@/components/ReceiptActions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ workspaceId?: string }> };

export default async function ReceiptDetailPage({ params, searchParams }: Props) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const workspaces = await query<DbRow & { id: string; name: string }>(
    `SELECT w.id,w.name FROM workspaces w JOIN workspace_members m ON m.workspace_id=w.id WHERE m.user_id=? ORDER BY w.created_at`,
    [user.id]
  );
  const workspaceId = search.workspaceId ?? workspaces[0]?.id;
  if (!workspaceId) notFound();
  const access = await getWorkspaceAccess(user.id, workspaceId);
  if (!access) notFound();
  const receipts = await query<DbRow & {
    id: string; merchant_name: string | null; purchase_date: string | null;
    total_amount_cents: number | null; currency: string; original_file_key: string;
    mime_type: string; ocr_status: string; ocr_raw_text: string | null;
    return_deadline_at: string | null; warranty_ends_at: string | null;
    burden_reversal_ends_at: string | null; manufacturer_warranty_ends_at: string | null;
    notes: string | null; category: string | null;
  }>(
    "SELECT * FROM receipts WHERE id=? AND workspace_id=?",
    [id, workspaceId]
  );
  const receipt = receipts[0];
  if (!receipt) notFound();
  const items = await query<DbRow & {
    id: string; name: string; quantity: number; unit_price_cents: number | null;
    serial_number: string | null; model_number: string | null; consumables_note: string | null;
  }>("SELECT * FROM receipt_items WHERE receipt_id=? AND workspace_id=? ORDER BY name", [id, workspaceId]);
  const fileUrl = `/api/files/${receipt.original_file_key.split("/").map(encodeURIComponent).join("/")}`;
  const currency = receipt.currency || "EUR";
  return <div className="min-h-screen">
    <AppNavigation name={access.name} workspaceId={workspaceId} />
    <main className="mx-auto max-w-5xl px-5 pb-28 pt-8 sm:px-8 lg:ml-64 lg:px-12 lg:pt-12">
      <Link href={`/receipts?workspaceId=${workspaceId}`} className="text-sm text-[#9298a5] hover:text-white">← Alle Belege</Link>
      <header className="mb-7 mt-5 flex flex-wrap items-start justify-between gap-4">
        <div><p className="mb-2 text-xs uppercase tracking-[.14em] text-[#858c99]">Beleg</p><h1 className="text-2xl font-semibold">{receipt.merchant_name ?? "Unbenannter Händler"}</h1><p className="mt-2 text-sm text-[#9298a5]">{receipt.purchase_date ?? "Kaufdatum wird erkannt"} · {receipt.total_amount_cents === null ? "Betrag offen" : (receipt.total_amount_cents / 100).toLocaleString("de-DE", { style: "currency", currency })}</p></div>
        <ReceiptActions receiptId={id} workspaceId={workspaceId} canDelete={canManage(access.role)} />
      </header>
      <div className="grid gap-6 lg:grid-cols-[1.05fr_.95fr]">
        <section className="overflow-hidden rounded-xl border border-[#282c35] bg-[#121419]">
          <div className="border-b border-[#282c35] px-5 py-4"><h2 className="text-sm font-semibold">Originalbeleg</h2></div>
          {receipt.mime_type === "application/pdf"
            ? <iframe title="Originalbeleg PDF" src={fileUrl} className="h-[650px] w-full bg-white" />
            : <Image unoptimized width={1200} height={1600} src={fileUrl} alt="Gespeicherter Kassenbon" className="mx-auto max-h-[700px] w-full object-contain p-3" />}
          <a href={fileUrl} download className="block border-t border-[#282c35] px-5 py-3 text-sm text-[#82aaff] hover:text-white">Originaldatei herunterladen</a>
        </section>
        <div className="space-y-6">
          <section className="rounded-xl border border-[#282c35] bg-[#121419] p-5">
            <h2 className="mb-4 text-sm font-semibold">Fristen & Erkennung</h2>
            <dl className="space-y-3 text-sm">
              <Deadline label="Rückgabe bis" value={receipt.return_deadline_at} />
              <Deadline label="Beweislastumkehr bis" value={receipt.burden_reversal_ends_at} />
              <Deadline label="Gesetzliche Gewährleistung bis" value={receipt.warranty_ends_at} />
              <Deadline label="Herstellergarantie bis" value={receipt.manufacturer_warranty_ends_at} />
              <div className="flex justify-between gap-3"><dt className="text-[#9298a5]">Texterkennung</dt><dd className="text-right">{receipt.ocr_status}</dd></div>
              {receipt.category && <div className="flex justify-between gap-3"><dt className="text-[#9298a5]">Kategorie</dt><dd>{receipt.category}</dd></div>}
            </dl>
          </section>
          <section className="rounded-xl border border-[#282c35] bg-[#121419] p-5">
            <div className="mb-4 flex items-center justify-between"><h2 className="text-sm font-semibold">Artikel & Geräte</h2><span className="text-xs text-[#858c99]">{items.length} Artikel</span></div>
            {items.length ? <div className="space-y-3">
              {items.map((item) => <article key={item.id} className="rounded-lg border border-[#282c35] bg-[#0e1014] p-4">
                <div className="flex items-start justify-between gap-3"><div><Link href={`/items/${item.id}?workspaceId=${workspaceId}`} className="text-sm font-medium hover:text-[#82aaff]">{item.name}</Link><p className="mt-1 text-xs text-[#858c99]">Menge {item.quantity}{item.serial_number ? ` · SN ${item.serial_number}` : ""}</p></div><span className="text-sm">{item.unit_price_cents === null ? "—" : (item.unit_price_cents / 100).toLocaleString("de-DE", { style: "currency", currency })}</span></div>
                <div className="mt-3"><ReceiptActions receiptId={id} workspaceId={workspaceId} itemId={item.id} itemName={item.name} canDelete={canManage(access.role)} /></div>
              </article>)}
            </div> : <p className="text-sm text-[#858c99]">Artikel werden nach der OCR-Erkennung hier angezeigt.</p>}
          </section>
        </div>
      </div>
      {receipt.ocr_raw_text && <details className="mt-6 rounded-xl border border-[#282c35] bg-[#121419] p-5">
        <summary className="cursor-pointer text-sm font-semibold">Erkannten Text ansehen</summary>
        <pre className="mt-4 max-h-80 overflow-auto whitespace-pre-wrap text-xs leading-5 text-[#b3bac6]">{receipt.ocr_raw_text}</pre>
      </details>}
    </main>
  </div>;
}

function Deadline({ label, value }: { label: string; value: string | null }) {
  return <div className="flex justify-between gap-3"><dt className="text-[#9298a5]">{label}</dt><dd className="text-right">{value?.slice(0, 10) ?? "Nicht festgelegt"}</dd></div>;
}
