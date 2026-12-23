export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 wrap-anywhere">
      {children}
    </p>
  );
}

/** A última atualização falhou, mas os dados de antes continuam na tela. */
export function StaleNote() {
  return <ErrorNote>Não foi possível atualizar. Os dados na tela podem estar velhos.</ErrorNote>;
}

export function Loading({ label = "Carregando…" }: { label?: string }) {
  return (
    <p role="status" className="py-8 text-center text-sm text-slate-600">
      {label}
    </p>
  );
}

export function WarningNote({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="flex flex-col items-start rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
      {children}
    </div>
  );
}

/** Só dá para apagar todos os ambientes pela API, mas aí a página não pode ficar em branco. */
export function NoEnvironments() {
  return (
    <p className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
      Este projeto não tem ambientes. Crie um pela API para usar as flags.
    </p>
  );
}
