import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Interruptor", template: "%s · Interruptor" },
  description: "Painel de feature flags do Interruptor",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
