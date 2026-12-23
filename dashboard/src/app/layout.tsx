import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Interruptor", template: "%s · Interruptor" },
  description: "Painel de feature flags do Interruptor",
  other: { google: "notranslate" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // O tradutor do navegador troca os nós de texto que o React atualiza: a página quebra, ou diz "Desligada" com a
  // flag ligada. Por isso ele fica de fora.
  return (
    <html lang="pt-BR" translate="no" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
