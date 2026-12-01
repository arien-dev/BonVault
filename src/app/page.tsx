import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowDownRight, ArrowUpRight, Clock3, Plus, ShieldCheck } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { query, type DbRow } from "@/db";
import { AppNavigation } from "@/components/AppNavigation";
import { classifyExpiry, daysRemaining } from "@/lib/warranty";

type ReceiptRow = DbRow & {
  id: string; merchant_name: string | null; purchase_date: string | null;
  total_amount_cents: number | null; currency: string; warranty_ends_at: string | null;
  return_deadline_at: string | null; manufacturer_warranty_ends_at: string | null;
  ocr_status: string;
};

const statusClass = {
  expired: "border-[#454952] bg-[#252830] text-[#a6abb5]",
  critical: "border-[#71373d] bg-[#351d22] text-[#ff858c]",
  warning: "border-[#6a5524] bg-[#302918] text-[#f4d36d]",
  safe: "border-[#285640] bg-[#192d24] text-[#7bd5a0]"
} as const;

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ workspaceId?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const workspaces = await query<DbRow & { id: string; name: string; type: string }>(
    `SELECT w.id,w.name,w.type FROM workspaces w JOIN workspace_members m ON m.workspace_id=w.id
     WHERE m.user_id=? ORDER BY w.created_at`,
    [user.id]
  );
  const requested = await searchParams;
  const workspace = workspaces.find((entry) => entry.id === requested.workspaceId) ?? workspaces[0];
  if (!workspace) redirect("/login");
  const receipts = await query<ReceiptRow>(
    `SELECT id,merchant_name,purchase_date,total_amount_cents,currency,warranty_ends_at,
      return_deadline_at,manufacturer_warranty_ends_at,ocr_status
     FROM receipts WHERE workspace_id=? ORDER BY COALESCE(purchase_date,created_at) DESC LIMIT 100`,
    [workspace.id]
  );
  const total = receipts.reduce((sum, item) => sum + (Number(item.total_amount_cents) || 0), 0);
  const deadlineCount = receipts.filter((r) => {
    const dates = [r.return_deadline_at, r.warranty_ends_at, r.manufacturer_warranty_ends_at].filter((v): v is string => !!v);
    return dates.some((date) => daysRemaining(date) >= 0 && daysRemaining(date) <= 60);
  }).length;
  const deadlines = receipts.flatMap((receipt) =>
    [
      ["Rückgabe", receipt.return_deadline_at],
      ["Gewährleistung", receipt.warranty_ends_at],
      ["Herstellergarantie", receipt.manufacturer_warranty_ends_at]
    ].filter((entry): entry is [string, string] => typeof entry[1] === "string")
      .map(([kind, date]) => ({ receipt, kind, date, days: daysRemaining(date), status: classifyExpiry(date) }))
  ).filter((item) => item.days >= 0 && item.days <= 60)
    .sort((a, b) => a.days - b.days).slice(0, 5);

  return (
    <div className="min-h-screen">
      <AppNavigation name={workspace.name} workspaceId={workspace.id} />
      <main className="mx-auto max-w-6xl px-5 pb-28 pt-8 sm:px-8 lg:ml-64 lg:px-12 lg:pb-12 lg:pt-12">
        <header className="mb-9 flex items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-[.15em] text-[#858c99]">Dein Haushalt</p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Guten Tag, {user.name.split(" ")[0]}</h1>
          </div>
          <Link href={`/receipts/new?workspaceId=${workspace.id}`} className="hidden items-center gap-2 rounded-lg bg-[#377dff] px-4 py-2.5 text-sm font-semibold sm:flex">
            <Plus size={17} /> Beleg erfassen
          </Link>
        </header>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <article className="rounded-xl border border-[#282c35] bg-[#121419] p-5">
            <div className="mb-5 flex items-center justify-between text-sm text-[#a4aab5]"><span>Erfasste Belege</span><ArchiveIcon /></div>
            <div className="text-3xl font-semibold tracking-tight">{receipts.length}</div>
            <div className="mt-2 text-xs text-[#818895]">in {workspace.name}</div>
          </article>
          <article className="rounded-xl border border-[#282c35] bg-[#121419] p-5">
            <div className="mb-5 flex items-center justify-between text-sm text-[#a4aab5]"><span>Dokumentierter Kaufwert</span>{total >= 0 ? <ArrowUpRight size={17} className="text-[#7bd5a0]" /> : <ArrowDownRight size={17} />}</div>
            <div className="text-3xl font-semibold tracking-tight">{(total / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" })}</div>
            <div className="mt-2 text-xs text-[#818895]">Summe aus erkannten Belegen</div>
          </article>
          <article className="rounded-xl border border-[#282c35] bg-[#121419] p-5">
            <div className="mb-5 flex items-center justify-between text-sm text-[#a4aab5]"><span>Fristen in 60 Tagen</span><Clock3 size={17} className="text-[#f4d36d]" /></div>
            <div className="text-3xl font-semibold tracking-tight">{deadlineCount}</div>
            <div className="mt-2 text-xs text-[#818895]">Belege mit anstehender Frist</div>
          </article>
        </section>

        <section className="mt-9 grid gap-8 xl:grid-cols-[1.4fr_1fr]">
          <div className="rounded-xl border border-[#282c35] bg-[#121419]">
            <div className="flex items-center justify-between border-b border-[#282c35] px-5 py-4">
              <div><h2 className="font-semibold">Letzte Belege</h2><p className="mt-1 text-xs text-[#828996]">Deine zuletzt erfassten Einkäufe</p></div>
              <Link href="/receipts" className="text-xs text-[#82aaff] hover:text-white">Alle ansehen</Link>
            </div>
            {receipts.length ? (
              <div className="divide-y divide-[#242830]">
                {receipts.slice(0, 6).map((receipt) => (
                  <Link key={receipt.id} href={`/receipts/${receipt.id}?workspaceId=${workspace.id}`} className="flex items-center justify-between gap-3 px-5 py-4 transition hover:bg-[#181b22]">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{receipt.merchant_name ?? "Beleg wird verarbeitet"}</div>
                      <div className="mt-1 text-xs text-[#858c99]">{receipt.purchase_date ?? (receipt.ocr_status === "pending" ? "OCR ausstehend" : "Kaufdatum nicht erkannt")}</div>
                    </div>
                    <div className="shrink-0 text-right text-sm font-medium">
                      {receipt.total_amount_cents === null ? "—" : (receipt.total_amount_cents / 100).toLocaleString("de-DE", { style: "currency", currency: receipt.currency || "EUR" })}
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center">
                <ShieldCheck className="mx-auto mb-3 text-[#6b9cff]" size={28} />
                <p className="text-sm font-medium">Dein Tresor ist bereit</p>
                <p className="mt-1 text-xs text-[#858c99]">Scanne deinen ersten Kassenbon oder lade eine Rechnung hoch.</p>
                <Link href={`/receipts/new?workspaceId=${workspace.id}`} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#377dff] px-4 py-2 text-sm font-semibold"><Plus size={16} /> Ersten Beleg erfassen</Link>
              </div>
            )}
          </div>
          <div className="rounded-xl border border-[#282c35] bg-[#121419]">
            <div className="border-b border-[#282c35] px-5 py-4">
              <h2 className="font-semibold">Anstehende Fristen</h2><p className="mt-1 text-xs text-[#828996]">Nächste Rückgabe- und Garantieenden</p>
            </div>
            {deadlines.length ? <div className="divide-y divide-[#242830]">
              {deadlines.map((deadline) => (
                <Link key={`${deadline.receipt.id}-${deadline.kind}`} href={`/receipts/${deadline.receipt.id}?workspaceId=${workspace.id}`} className="flex items-start justify-between gap-3 px-5 py-4 hover:bg-[#181b22]">
                  <div className="min-w-0"><div className="truncate text-sm font-medium">{deadline.receipt.merchant_name ?? "Beleg"}</div><div className="mt-1 text-xs text-[#858c99]">{deadline.kind} · {deadline.date.slice(0, 10)}</div></div>
                  <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium ${statusClass[deadline.status]}`}>{deadline.days === 0 ? "Heute" : `${deadline.days} Tage`}</span>
                </Link>
              ))}
            </div> : <div className="px-5 py-10 text-center text-sm text-[#858c99]">Keine anstehenden Fristen.</div>}
          </div>
        </section>
      </main>
    </div>
  );
}

function ArchiveIcon() {
  return <span className="text-[#6b9cff]">▤</span>;
}
