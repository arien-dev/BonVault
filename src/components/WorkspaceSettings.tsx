"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Clipboard, Download, Plus, Trash2, UserPlus } from "lucide-react";

export function WorkspaceSettings(props: {
  workspaceId: string;
  workspaceName: string;
  role: string;
  inboundEmailToken: string;
  inboundEmailDomain: string;
  members: Array<{ id: string; email: string; name: string; role: string }>;
  workspaces: Array<{ id: string; name: string; type: string }>;
}) {
  const router = useRouter();
  const [inviteUrl, setInviteUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canManage = props.role === "owner" || props.role === "admin";

  async function createWorkspace(form: FormData) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.get("workspaceName") })
      });
      const result = await response.json() as { id?: string; error?: string };
      if (!response.ok || !result.id) throw new Error(result.error ?? "Workspace konnte nicht erstellt werden");
      router.push(`/settings/workspace?workspaceId=${result.id}`);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Workspace-Erstellung fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  async function createInvite(form: FormData) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/workspaces/${props.workspaceId}/invitations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), role: form.get("role") })
      });
      const result = await response.json() as { inviteUrl?: string; error?: string };
      if (!response.ok || !result.inviteUrl) throw new Error(result.error ?? "Einladung konnte nicht erstellt werden");
      setInviteUrl(result.inviteUrl);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Einladung fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  async function exportHousehold() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/workspaces/${props.workspaceId}/insurance-export`, { method: "POST" });
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw new Error(result.error ?? "Export fehlgeschlagen");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "bonvault-hausrat-export.zip";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Export fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  async function updateMember(userId: string, role: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/workspaces/${props.workspaceId}/members/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role })
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Rolle konnte nicht geändert werden");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Rollenänderung fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(userId: string) {
    if (!window.confirm("Mitglied aus diesem Workspace entfernen?")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/workspaces/${props.workspaceId}/members/${userId}`, { method: "DELETE" });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Mitglied konnte nicht entfernt werden");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Entfernen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-6">
    <section className="rounded-xl border border-[#282c35] bg-[#121419] p-5">
      <h2 className="mb-4 font-semibold">Deine Workspaces</h2>
      <div className="flex flex-wrap gap-2">
        {props.workspaces.map((workspace) => <Link key={workspace.id} href={`/settings/workspace?workspaceId=${workspace.id}`} className={`rounded-lg border px-3 py-2 text-sm ${workspace.id === props.workspaceId ? "border-[#377dff] bg-[#17243c] text-white" : "border-[#363b46] text-[#c5cad3] hover:bg-[#1b1e25]"}`}>{workspace.name}</Link>)}
      </div>
      <form action={createWorkspace} className="mt-4 flex flex-wrap gap-2 border-t border-[#282c35] pt-4">
        <input required name="workspaceName" maxLength={100} placeholder="Neuer Haushalt / Workspace" className="min-w-[220px] flex-1 rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-sm" />
        <button disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-[#363b46] px-3 py-2.5 text-sm disabled:opacity-50"><Plus size={16} /> Haushalt erstellen</button>
      </form>
    </section>
    <section className="rounded-xl border border-[#282c35] bg-[#121419] p-5">
      <h2 className="mb-1 font-semibold">Mitglieder</h2>
      <p className="mb-5 text-sm text-[#9298a5]">Zugriff für Haushalt und Familie verwalten.</p>
      <div className="divide-y divide-[#282c35]">
        {props.members.map((member) => <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
          <div><p>{member.name}</p><p className="mt-1 text-xs text-[#858c99]">{member.email}</p></div>
          {canManage && member.role !== "owner" && (member.role !== "admin" || props.role === "owner") ? <div className="flex items-center gap-2">
            <select aria-label={`Rolle für ${member.name}`} value={member.role} disabled={busy} onChange={(event) => void updateMember(member.id, event.target.value)} className="rounded-lg border border-[#363b46] bg-[#0b0c0f] px-2 py-1.5 text-xs">
              <option value="member">Mitglied</option><option value="viewer">Nur lesen</option>{props.role === "owner" && <option value="admin">Admin</option>}
            </select>
            <button aria-label={`${member.name} entfernen`} disabled={busy} onClick={() => void removeMember(member.id)} className="rounded p-1.5 text-[#ff858c] hover:bg-[#351d22]"><Trash2 size={15} /></button>
          </div> : <span className="rounded-full border border-[#363b46] px-2.5 py-1 text-xs text-[#b8bec9]">{member.role}</span>}
        </div>)}
      </div>
      {canManage && <form action={createInvite} className="mt-5 grid gap-3 border-t border-[#282c35] pt-5 sm:grid-cols-[1fr_150px_auto]">
        <input required type="email" name="email" placeholder="person@example.com" className="rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-sm outline-none focus:border-[#377dff]" />
        <select name="role" defaultValue="member" className="rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-sm">
          <option value="member">Mitglied</option><option value="viewer">Nur lesen</option><option value="admin">Admin</option>
        </select>
        <button disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#377dff] px-3 py-2.5 text-sm font-semibold disabled:opacity-50"><UserPlus size={16} /> Einladung</button>
      </form>}
      {inviteUrl && <div className="mt-4 rounded-lg border border-[#285640] bg-[#192d24] p-3 text-sm">
        <p className="mb-2 text-[#7bd5a0]">Einladungslink, 7 Tage gültig:</p><code className="break-all text-xs text-white">{inviteUrl}</code>
        <button onClick={() => void navigator.clipboard.writeText(inviteUrl)} className="ml-2 inline-flex items-center gap-1 text-xs text-[#b8bec9]"><Clipboard size={13} /> Kopieren</button>
      </div>}
    </section>
    <section className="rounded-xl border border-[#282c35] bg-[#121419] p-5">
      <h2 className="mb-1 font-semibold">E-Mail an BonVault</h2>
      <p className="mb-4 text-sm text-[#9298a5]">Weitergeleitete Belege werden per OCR diesem Workspace hinzugefügt.</p>
      {canManage ? <code className="block break-all rounded-lg bg-[#0b0c0f] p-3 text-xs text-[#c5cad3]">{props.inboundEmailToken}@{props.inboundEmailDomain}</code> : <p className="text-sm text-[#9298a5]">Nur Workspace-Admins können die Import-Adresse sehen.</p>}
      {!canManage && <span className="sr-only">{props.inboundEmailToken}</span>}
    </section>
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#282c35] bg-[#121419] p-5">
      <div><h2 className="font-semibold">Hausrat-Report</h2><p className="mt-1 text-sm text-[#9298a5]">Inventarliste mit Originalbelegen als ZIP exportieren.</p></div>
      <button disabled={busy || !canManage} onClick={exportHousehold} className="inline-flex items-center gap-2 rounded-lg border border-[#363b46] px-3 py-2.5 text-sm font-medium disabled:opacity-50"><Download size={16} /> ZIP exportieren</button>
    </section>
    {error && <p role="alert" className="text-sm text-[#ff858c]">{error}</p>}
  </div>;
}
