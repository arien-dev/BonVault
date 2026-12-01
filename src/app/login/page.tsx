import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { AuthForm } from "@/components/AuthForm";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  return <main className="grid min-h-screen place-items-center px-5 py-12">
    <div className="w-full max-w-sm">
      <AuthForm />
      <p className="mt-5 text-center text-xs leading-5 text-[#777e8b]">Self-Hosted · Deine Dateien bleiben in deiner Infrastruktur.</p>
    </div>
  </main>;
}
