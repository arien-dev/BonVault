"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Receipt = {
  id: string;
  merchant_name: string | null;
  purchase_date: string | null;
  total_amount_cents: number | null;
  currency: string;
  ocr_status: string;
};

export function ReceiptSearch({ workspaceId, initial }: { workspaceId: string; initial: Receipt[] }) {
  const [term, setTerm] = useState("");
  const [receipts, setReceipts] = useState(initial);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!term.trim()) {
      setReceipts(initial);
      setError("");
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/receipts?workspaceId=${encodeURIComponent(workspaceId)}&q=${encodeURIComponent(term.trim())}`);
        const result = await response.json() as { receipts?: Receipt[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Suche fehlgeschlagen");
        setReceipts(result.receipts ?? []);
        setError("");
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Suche fehlgeschlagen");
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [term, workspaceId, initial]);

  return <>
    <label className="mb-5 block">
      <span className="sr-only">Belege durchsuchen</span>
      <input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Händler, Artikel, Seriennummer, Text …" className="w-full rounded-lg border border-[#303540] bg-[#121419] px-4 py-3 text-sm text-white outline-none placeholder:text-[#777e8b] focus:border-[#377dff]" />
    </label>
    <div className="overflow-hidden rounded-xl border border-[#282c35] bg-[#121419]">
      {error && <p role="alert" className="border-b border-[#282c35] px-5 py-3 text-sm text-[#ff858c]">{error}</p>}
      {receipts.length ? receipts.map((receipt) => <Link key={receipt.id} href={`/receipts/${receipt.id}?workspaceId=${workspaceId}`} className="flex items-center justify-between gap-4 border-b border-[#242830] px-5 py-4 last:border-0 hover:bg-[#181b22]">
        <div><p className="text-sm font-medium">{receipt.merchant_name ?? "Beleg wird verarbeitet"}</p><p className="mt-1 text-xs text-[#858c99]">{receipt.purchase_date ?? `OCR: ${receipt.ocr_status}`}</p></div>
        <span className="text-sm">{receipt.total_amount_cents === null ? "—" : (receipt.total_amount_cents / 100).toLocaleString("de-DE", { style: "currency", currency: receipt.currency || "EUR" })}</span>
      </Link>) : <div className="p-12 text-center text-sm text-[#9298a5]">{term ? "Keine passenden Belege gefunden." : "Noch keine Belege vorhanden."}</div>}
    </div>
  </>;
}
