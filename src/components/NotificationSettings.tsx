"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, Trash2 } from "lucide-react";

type Channel = { id: string; type: string; days_before_expiry: string; enabled: boolean | number };

function decodeVapidKey(value: string): ArrayBuffer {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/") + padding);
  const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  const key = new Uint8Array(bytes.byteLength);
  key.set(bytes);
  return key.buffer;
}

export function NotificationSettings(props: { workspaceId: string; vapidPublicKey: string; canManage: boolean }) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [type, setType] = useState<"email" | "webhook">("email");
  const [email, setEmail] = useState("");
  const [url, setUrl] = useState("");
  const [days, setDays] = useState("30,7,1");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const response = await fetch(`/api/workspaces/${props.workspaceId}/notification-channels`);
    const result = await response.json() as { channels?: Channel[]; error?: string };
    if (!response.ok) throw new Error(result.error ?? "Benachrichtigungen konnten nicht geladen werden");
    setChannels(result.channels ?? []);
  }, [props.workspaceId]);

  useEffect(() => {
    void load().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Laden fehlgeschlagen"));
  }, [load]);

  async function createChannel(input: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/workspaces/${props.workspaceId}/notification-channels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input)
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Kanal konnte nicht gespeichert werden");
      await load();
      setMessage("Benachrichtigungskanal hinzugefügt.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  async function submit(form: FormData) {
    const offsets = String(form.get("daysBeforeExpiry") ?? "30,7,1")
      .split(",").map((value) => Number(value.trim())).filter((value) => Number.isInteger(value) && value >= 0 && value <= 3650);
    if (!offsets.length) {
      setError("Gib mindestens einen gültigen Tag-vor-Ablauf-Wert ein.");
      return;
    }
    if (type === "email") {
      await createChannel({ type, email, daysBeforeExpiry: offsets });
    } else {
      await createChannel({ type, url, daysBeforeExpiry: offsets });
    }
  }

  async function subscribePush() {
    if (!props.vapidPublicKey) {
      setError("Web Push ist auf dem Server nicht konfiguriert.");
      return;
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setError("Dieser Browser unterstützt keine Web-Push-Benachrichtigungen.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const registration = await navigator.serviceWorker.ready;
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Benachrichtigungen wurden nicht freigegeben.");
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(props.vapidPublicKey)
      });
      const offsets = days.split(",").map((value) => Number(value.trim())).filter((value) => Number.isInteger(value) && value >= 0 && value <= 3650);
      await createChannel({ type: "webpush", subscription: subscription.toJSON(), daysBeforeExpiry: offsets });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Web Push konnte nicht aktiviert werden");
    } finally {
      setBusy(false);
    }
  }

  async function remove(channelId: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/workspaces/${props.workspaceId}/notification-channels`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channelId })
      });
      if (!response.ok) throw new Error("Kanal konnte nicht entfernt werden");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Entfernen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return <section className="rounded-xl border border-[#282c35] bg-[#121419] p-5">
    <h2 className="mb-1 font-semibold">Fristen-Erinnerungen</h2>
    <p className="mb-5 text-sm text-[#9298a5]">Erinnerungen über E-Mail, Web Push oder einen HTTPS-Webhook erhalten.</p>
    {channels.length > 0 && <div className="mb-5 divide-y divide-[#282c35] rounded-lg border border-[#282c35] px-3">
      {channels.map((channel) => <div key={channel.id} className="flex items-center justify-between gap-3 py-3 text-sm">
        <div className="flex items-center gap-2"><Bell size={15} className="text-[#82aaff]" /><span className="capitalize">{channel.type}</span><span className="text-xs text-[#858c99]">{channel.days_before_expiry} Tage vorher</span></div>
        {props.canManage && <button aria-label="Kanal entfernen" disabled={busy} onClick={() => void remove(channel.id)} className="text-[#ff858c]"><Trash2 size={15} /></button>}
      </div>)}
    </div>}
    {props.canManage && <form action={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <select value={type} onChange={(event) => setType(event.target.value as "email" | "webhook")} className="rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-sm">
          <option value="email">E-Mail</option><option value="webhook">Webhook (Discord, Telegram, ntfy, Gotify)</option>
        </select>
        {type === "email" ? <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="E-Mail-Adresse" className="rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-sm" /> :
          <input type="url" required value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://…" className="rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-sm" />}
      </div>
      <div className="flex flex-wrap gap-3">
        <input name="daysBeforeExpiry" value={days} onChange={(event) => setDays(event.target.value)} aria-label="Erinnerungstage" className="min-w-0 flex-1 rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-sm" />
        <button disabled={busy} className="rounded-lg bg-[#377dff] px-4 py-2.5 text-sm font-semibold disabled:opacity-50">Kanal hinzufügen</button>
      </div>
      <p className="text-xs text-[#747b88]">Kommagetrennte Tage vor Fristende, zum Beispiel 30,7,1.</p>
    </form>}
    {props.canManage && props.vapidPublicKey && <button disabled={busy} onClick={() => void subscribePush()} className="mt-4 rounded-lg border border-[#363b46] px-3 py-2 text-sm hover:bg-[#1b1e25]">Web Push auf diesem Gerät aktivieren</button>}
    {message && <p role="status" className="mt-3 text-sm text-[#7bd5a0]">{message}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-[#ff858c]">{error}</p>}
  </section>;
}
