import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ServiceWorker } from "@/components/ServiceWorker";

export const metadata: Metadata = {
  title: "BonVault",
  description: "Belege, Inventar und Garantiefristen sicher verwalten.",
  manifest: "/manifest.webmanifest"
};
export const viewport: Viewport = {
  themeColor: "#0b0c0f",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="de"><body><ServiceWorker />{children}</body></html>;
}
