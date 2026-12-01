"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

export function LogoutButton() {
  const router = useRouter();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }
  return <button onClick={() => void logout()} className="mt-4 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-[#9298a5] hover:bg-[#181b22] hover:text-white">
    <LogOut size={17} /> Abmelden
  </button>;
}
