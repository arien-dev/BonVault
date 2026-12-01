"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(form: FormData) {
    setBusy(true);
    setError("");
    const body = Object.fromEntries(form.entries());
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Anmeldung fehlgeschlagen");
      router.replace("/");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Anmeldung fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-sm rounded-2xl border border-[#282c35] bg-[#121419] p-6 sm:p-8">
      <div className="mb-7">
        <div className="mb-5 grid size-11 place-items-center rounded-xl bg-[#377dff] font-bold">B</div>
        <h1 className="text-2xl font-semibold tracking-tight">{mode === "login" ? "Willkommen zurück" : "Tresor erstellen"}</h1>
        <p className="mt-2 text-sm text-[#9298a5]">{mode === "login" ? "Melde dich bei deinem BonVault an." : "Deine Belege bleiben in deinem eigenen Tresor."}</p>
      </div>
      <form action={submit} className="space-y-4">
        {mode === "register" && <label className="block text-sm text-[#c5cad3]">Name<input required name="name" autoComplete="name" maxLength={100} className="mt-2 block w-full rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-white outline-none focus:border-[#377dff]" /></label>}
        <label className="block text-sm text-[#c5cad3]">E-Mail<input required name="email" type="email" autoComplete="email" maxLength={254} className="mt-2 block w-full rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-white outline-none focus:border-[#377dff]" /></label>
        <label className="block text-sm text-[#c5cad3]">Passwort<input required name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "login" ? 1 : 12} maxLength={128} className="mt-2 block w-full rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-white outline-none focus:border-[#377dff]" /></label>
        {error && <p role="alert" className="rounded-lg border border-[#71373d] bg-[#351d22] px-3 py-2 text-sm text-[#ff858c]">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-[#377dff] px-4 py-3 text-sm font-semibold text-white hover:bg-[#2569eb] disabled:opacity-60">
          {busy ? "Einen Moment …" : mode === "login" ? "Anmelden" : "Konto erstellen"}
        </button>
      </form>
      <button onClick={() => { setError(""); setMode(mode === "login" ? "register" : "login"); }} className="mt-5 w-full text-center text-sm text-[#9298a5] hover:text-white">
        {mode === "login" ? "Noch kein Konto? Registrieren" : "Bereits registriert? Anmelden"}
      </button>
    </div>
  );
}
