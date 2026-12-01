"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ItemEditor(props: {
  itemId: string;
  workspaceId: string;
  name: string;
  serialNumber: string | null;
  modelNumber: string | null;
  consumablesNote: string | null;
  isInsuredAsset: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function save(form: FormData) {
    setBusy(true);
    setError("");
    setMessage("");
    const body = {
      workspaceId: props.workspaceId,
      name: form.get("name"),
      serialNumber: form.get("serialNumber") || null,
      modelNumber: form.get("modelNumber") || null,
      consumablesNote: form.get("consumablesNote") || null,
      isInsuredAsset: form.get("isInsuredAsset") === "on"
    };
    try {
      const response = await fetch(`/api/items/${props.itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Speichern fehlgeschlagen");
      setMessage("Änderungen gespeichert.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return <form action={save} className="space-y-4 rounded-xl border border-[#282c35] bg-[#121419] p-5">
    <label className="block text-sm text-[#c5cad3]">Artikelname<input name="name" required maxLength={200} defaultValue={props.name} readOnly={!props.canEdit} className="mt-2 block w-full rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2 text-white" /></label>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-sm text-[#c5cad3]">Seriennummer<input name="serialNumber" maxLength={200} defaultValue={props.serialNumber ?? ""} readOnly={!props.canEdit} className="mt-2 block w-full rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2 text-white" /></label>
      <label className="block text-sm text-[#c5cad3]">Modellnummer<input name="modelNumber" maxLength={200} defaultValue={props.modelNumber ?? ""} readOnly={!props.canEdit} className="mt-2 block w-full rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2 text-white" /></label>
    </div>
    <label className="block text-sm text-[#c5cad3]">Ersatzteile & Verbrauchsmaterial<textarea name="consumablesNote" maxLength={2000} defaultValue={props.consumablesNote ?? ""} readOnly={!props.canEdit} rows={3} className="mt-2 block w-full resize-y rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2 text-white" /></label>
    <label className="flex items-center gap-2 text-sm text-[#c5cad3]"><input type="checkbox" name="isInsuredAsset" defaultChecked={props.isInsuredAsset} disabled={!props.canEdit} className="accent-[#377dff]" /> In Hausrat-Report aufnehmen</label>
    {props.canEdit && <button disabled={busy} className="rounded-lg bg-[#377dff] px-4 py-2.5 text-sm font-semibold disabled:opacity-50">{busy ? "Speichere …" : "Änderungen speichern"}</button>}
    {message && <p role="status" className="text-sm text-[#7bd5a0]">{message}</p>}
    {error && <p role="alert" className="text-sm text-[#ff858c]">{error}</p>}
  </form>;
}
