import { notFound, redirect } from "next/navigation";
import { currentUser, getWorkspaceAccess } from "@/lib/auth";
import { query, type DbRow } from "@/db";
import { AppNavigation } from "@/components/AppNavigation";
import { WorkspaceSettings } from "@/components/WorkspaceSettings";
import { NotificationSettings } from "@/components/NotificationSettings";
import { config } from "@/lib/config";

export default async function WorkspaceSettingsPage({ searchParams }: {
  searchParams: Promise<{ workspaceId?: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const workspaces = await query<DbRow & { id: string; name: string; type: string; inbound_email_token: string }>(
    `SELECT w.id,w.name,w.type,w.inbound_email_token FROM workspaces w
     JOIN workspace_members m ON m.workspace_id=w.id WHERE m.user_id=? ORDER BY w.created_at`,
    [user.id]
  );
  const search = await searchParams;
  const workspace = workspaces.find((entry) => entry.id === search.workspaceId) ?? workspaces[0];
  if (!workspace) notFound();
  const access = await getWorkspaceAccess(user.id, workspace.id);
  if (!access) notFound();
  const members = await query<DbRow & { id: string; email: string; name: string; role: string }>(
    `SELECT u.id,u.email,u.name,m.role FROM workspace_members m JOIN users u ON u.id=m.user_id
     WHERE m.workspace_id=? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,u.name`,
    [workspace.id]
  );
  return <div className="min-h-screen">
    <AppNavigation name={workspace.name} workspaceId={workspace.id} />
    <main className="mx-auto max-w-4xl px-5 pb-28 pt-8 sm:px-8 lg:ml-64 lg:px-12 lg:pt-12">
      <p className="mb-2 text-xs uppercase tracking-[.14em] text-[#858c99]">Einstellungen</p>
      <h1 className="mb-2 text-2xl font-semibold">Workspace</h1>
      <p className="mb-7 text-sm text-[#9298a5]">{workspace.name} · Rolle: {access.role}</p>
      <WorkspaceSettings workspaceId={workspace.id} workspaceName={workspace.name} role={access.role} inboundEmailToken={workspace.inbound_email_token} inboundEmailDomain={config.INBOUND_EMAIL_DOMAIN} members={members} workspaces={workspaces} />
      <div className="mt-6"><NotificationSettings workspaceId={workspace.id} vapidPublicKey={config.VAPID_PUBLIC_KEY} canManage={access.role === "owner" || access.role === "admin"} /></div>
    </main>
  </div>;
}
