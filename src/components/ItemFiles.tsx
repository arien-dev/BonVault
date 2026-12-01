"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, FileUp } from "lucide-react";

export function ItemFiles({ itemId, workspaceId }: { itemId: string; workspaceId: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function upload(file: File | undefined, fileKind: "serialPhoto" | "manualFile") {
    if (!file) return;
    setBusy(true);
    setError("");
    const form = new FormData();
    form.set("workspaceId", workspaceId);
    form.set("fileKind", fileKind);
    form.set("file", file);
    try {
      const response = await fetch(`/api/items/${itemId}/files`, { method: "POST", body: form });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Datei-Upload fehlgeschlagen");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Datei-Upload fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return <div className="mb-6 flex flex-wrap gap-2 rounded-xl border border-[#282c35] bg-[#121419] p-4">
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#363b46] px-3 py-2 text-sm hover:bg-[#1b1e25]">
      <Camera size={16} /> Typenschildfoto<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={busy} onChange={(event) => void upload(event.target.files?.[0], "serialPhoto")} />
    </label>
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#363b46] px-3 py-2 text-sm hover:bg-[#1b1e25]">
      <FileUp size={16} /> Anleitung (PDF)<input className="sr-only" type="file" accept="application/pdf" disabled={busy} onChange={(event) => void upload(event.target.files?.[0], "manualFile")} />
    </label>
    {busy && <span className="self-center text-xs text-[#9298a5]">Upload läuft …</span>}
    {error && <p role="alert" className="w-full text-xs text-[#ff858c]">{error}</p>}
  </div>;
}
