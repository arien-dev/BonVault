"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function accept() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: params.token })
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Einladung konnte nicht angenommen werden");
      router.replace("/");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Einladung fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return <main className="grid min-h-screen place-items-center px-5">
    <section className="w-full max-w-md rounded-2xl border border-[#282c35] bg-[#121419] p-7">
      <h1 className="text-2xl font-semibold">Workspace-Einladung</h1>
      <p className="mt-2 text-sm text-[#9298a5]">Melde dich mit der eingeladenen E-Mail-Adresse an, um dem Haushalt beizutreten.</p>
      <button onClick={accept} disabled={busy} className="mt-6 w-full rounded-lg bg-[#377dff] px-4 py-3 text-sm font-semibold disabled:opacity-50">{busy ? "Wird verarbeitet …" : "Einladung annehmen"}</button>
      <Link href="/login" className="mt-4 block text-center text-sm text-[#82aaff]">Noch nicht angemeldet?</Link>
      {error && <p role="alert" className="mt-4 text-sm text-[#ff858c]">{error}</p>}
    </section>
  </main>;
}
