"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Trash2 } from "lucide-react";

export function ReceiptActions(props: {
  receiptId: string;
  workspaceId: string;
  itemId?: string;
  itemName?: string;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function exportCertificate() {
    if (!props.itemId) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/receipts/${props.receiptId}/resale-certificate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: props.workspaceId, itemId: props.itemId })
      });
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw new Error(result.error ?? "PDF konnte nicht erstellt werden");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "bonvault-garantienachweis.pdf";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Export fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  async function removeReceipt() {
    if (!window.confirm("Diesen Beleg und seine Artikel endgültig löschen?")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/receipts/${props.receiptId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: props.workspaceId })
      });
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw new Error(result.error ?? "Beleg konnte nicht gelöscht werden");
      }
      router.replace(`/receipts?workspaceId=${props.workspaceId}`);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Löschen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return <div className="flex flex-wrap items-center gap-2">
    {props.itemId && <button disabled={busy} onClick={exportCertificate} className="inline-flex items-center gap-2 rounded-lg bg-[#377dff] px-3 py-2 text-sm font-medium disabled:opacity-50"><Download size={16} />{busy ? "Erstelle …" : "Garantie-Zertifikat"}</button>}
    {props.canDelete && !props.itemId && <button disabled={busy} onClick={removeReceipt} className="inline-flex items-center gap-2 rounded-lg border border-[#71373d] px-3 py-2 text-sm text-[#ff858c] disabled:opacity-50"><Trash2 size={16} /> Beleg löschen</button>}
    {error && <span role="alert" className="w-full text-xs text-[#ff858c]">{error}</span>}
  </div>;
}
