import Link from "next/link";
import { Archive, LayoutDashboard, Plus, Settings2 } from "lucide-react";
import { LogoutButton } from "@/components/LogoutButton";

const links = [
  { href: "/", label: "Übersicht", icon: LayoutDashboard },
  { href: "/receipts", label: "Belege", icon: Archive },
  { href: "/settings/workspace", label: "Workspace", icon: Settings2 }
];

export function AppNavigation({ name, workspaceId }: { name: string; workspaceId: string }) {
  const hrefFor = (href: string) => `${href}${href.includes("?") ? "&" : "?"}workspaceId=${encodeURIComponent(workspaceId)}`;
  return (
    <>
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-[#282c35] bg-[#0e1014] px-5 py-7 lg:flex lg:flex-col">
        <Link href={hrefFor("/")} className="mb-12 flex items-center gap-3 text-lg font-semibold tracking-tight">
          <span className="grid size-9 place-items-center rounded-xl bg-[#377dff] text-sm font-bold">B</span> BonVault
        </Link>
        <p className="mb-3 truncate px-3 text-xs font-medium uppercase tracking-[.14em] text-[#747b88]">{name}</p>
        <nav className="space-y-1">
          {links.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={hrefFor(href)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-[#adb3bf] transition hover:bg-[#181b22] hover:text-white">
              <Icon size={18} strokeWidth={1.8} />{label}
            </Link>
          ))}
        </nav>
        <Link href={hrefFor("/receipts/new")} className="mt-auto flex items-center justify-center gap-2 rounded-lg bg-[#377dff] px-4 py-3 text-sm font-semibold text-white hover:bg-[#2569eb]">
          <Plus size={18} /> Beleg hinzufügen
        </Link>
        <LogoutButton />
      </aside>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-[#282c35] bg-[#0e1014]/95 px-2 pb-[env(safe-area-inset-bottom)] pt-2 backdrop-blur lg:hidden">
        {links.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={hrefFor(href)} className="flex flex-col items-center gap-1 py-2 text-[10px] text-[#aeb4c0]">
            <Icon size={19} strokeWidth={1.8} />{label}
          </Link>
        ))}
        <Link href={hrefFor("/receipts/new")} className="flex flex-col items-center gap-1 py-2 text-[10px] text-[#6b9cff]">
          <Plus size={19} />Hinzufügen
        </Link>
      </nav>
    </>
  );
}
