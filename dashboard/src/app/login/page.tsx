"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, exactText, inputClass } from "@/components/ui/Button";
import { ErrorNote } from "@/components/ui/Notice";
import { readDetail } from "@/lib/api";
import { useHydrated } from "@/lib/hooks";
import { pageAfterLogin } from "@/lib/next-page";

const WELCOME = "Entre para gerenciar suas feature flags.";

/** Num Suspense: a página é gerada no build, quando ainda não há endereço para ler. */
function Welcome() {
  return useSearchParams().has("next") ? "Entre para voltar à página que você abriu." : WELCOME;
}

export default function LoginPage() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hydrated = useHydrated();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // O teclado do celular põe um espaço depois da palavra sugerida.
        body: JSON.stringify({ username: String(form.get("username")).trim(), password: form.get("password") }),
      });
      if (!response.ok) {
        setError(await readDetail(response));
      } else if ((await fetch("/api/backend/auth/me")).status === 401) {
        // Sem isto a próxima página traria a pessoa de volta para cá, sem dizer por quê.
        setError("O navegador não guardou a sessão. Libere os cookies deste endereço e, em produção, abra o painel por HTTPS.");
      } else {
        // Recarga completa, para limpar o cache do SWR, e sem deixar o login no Voltar do navegador.
        window.location.replace(pageAfterLogin(window.location.search, window.location.origin));
        return;
      }
    } catch {
      setError("Não foi possível falar com o servidor.");
    }
    setBusy(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="inline-block h-3 w-6 rounded-full bg-emerald-600" />
          <h1 className="text-xl font-semibold">Interruptor</h1>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          <Suspense fallback={WELCOME}>
            <Welcome />
          </Suspense>
        </p>
        {/* post: se o navegador enviar o formulário sem o JavaScript, a senha não vai para o endereço. */}
        <form method="post" onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="username" className="text-sm font-medium text-slate-700">
              Usuário
            </label>
            <input id="username" name="username" autoComplete="username" required {...exactText} className={`${inputClass} mt-1`} />
          </div>
          <div>
            <label htmlFor="password" className="text-sm font-medium text-slate-700">
              Senha
            </label>
            <input id="password" name="password" type="password" autoComplete="current-password" required className={`${inputClass} mt-1`} />
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          {/* Desligado até o JavaScript chegar. Sem o autoComplete, o Firefox devolve o botão ligado ao recarregar. */}
          <Button type="submit" variant="primary" disabled={!hydrated} inactive={busy} className="w-full" {...{ autoComplete: "off" }}>
            {busy ? "Entrando…" : "Entrar"}
          </Button>
        </form>
      </div>
    </main>
  );
}
