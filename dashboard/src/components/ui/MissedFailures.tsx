"use client";

import { createContext, use, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useOnScreen } from "@/lib/hooks";
import { ErrorNote } from "./Notice";

const Report = createContext<(failure: string) => void>(() => {});

/** Tempo na tela para uma falha contar como vista. */
const SEEN_MS = 5000;

/** Mostra, na página em que a pessoa estiver, as falhas de pedidos cuja tela ela deixou antes de poder vê-las. */
export function MissedFailures({ children }: { children: ReactNode }) {
  const [failures, setFailures] = useState<string[]>([]);
  const report = useCallback((failure: string) => setFailures((all) => [...all, failure]), []);
  const content = useRef<HTMLDivElement>(null);

  function dismiss() {
    setFailures([]);
    // O botão some junto com o aviso, e o foco iria para o começo da página.
    content.current?.focus();
  }

  return (
    <Report value={report}>
      {failures.length > 0 && (
        <div className="sticky top-2 z-10 mb-5">
          <ErrorNote onClose={dismiss}>
            {failures.map((failure, i) => (
              <span key={i} className="block">
                {failure}
              </span>
            ))}
          </ErrorNote>
        </div>
      )}
      <div ref={content} tabIndex={-1} className="focus:outline-none">
        {children}
      </div>
    </Report>
  );
}

/**
 * Enquanto está na tela, o componente mostra a própria falha, e `showing` diz qual é. Ela vai para o aviso do topo se
 * chega depois que ele saiu ou se mal tinha aparecido: a troca de página podia já estar a caminho. A função devolvida
 * recebe cada falha, porque nem toda chega a aparecer: o React não para de desenhar a próxima página por causa dela.
 */
export function useMissedFailure(showing: string | null) {
  const report = use(Report);
  const onScreen = useOnScreen();
  const last = useRef<{ failure: string; since: number } | null>(null);
  // Sem dependências: a falha que o componente decidiu não mostrar também não vai para o topo.
  useLayoutEffect(() => {
    if (last.current?.failure !== showing) last.current = showing ? { failure: showing, since: Date.now() } : null;
  });
  useLayoutEffect(
    () => () => {
      if (last.current && Date.now() - last.current.since < SEEN_MS) report(last.current.failure);
    },
    [report],
  );
  return (failure: string) => {
    if (onScreen.current) last.current = { failure, since: Date.now() };
    else report(failure);
  };
}
