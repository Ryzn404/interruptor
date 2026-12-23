import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Página não encontrada" };

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-4 text-center">
      <h1 className="text-2xl font-semibold">Página não encontrada</h1>
      <p className="text-sm text-slate-700">O endereço pode ter mudado ou ter sido digitado errado.</p>
      <Link href="/" className="text-sm font-medium text-emerald-800 underline">
        Ir para as flags
      </Link>
    </main>
  );
}
