"use client";

import { createContext, use, useCallback, useRef, useState, type ReactNode } from "react";
import { useOnScreen } from "@/lib/hooks";
import { ErrorNote } from "./Notice";

const Report = createContext<(failure: string) => void>(() => {});

/** Mostra, na página em que a pessoa estiver, as falhas de pedidos cuja tela ela deixou antes da resposta. */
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

/** A função devolvida só avisa se o componente já saiu da tela. Enquanto está nela, ele mesmo mostra a falha. */
export function useMissedFailure() {
  const report = use(Report);
  const onScreen = useOnScreen();
  return (failure: string) => {
    if (!onScreen.current) report(failure);
  };
}
