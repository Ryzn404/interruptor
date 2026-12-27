"use client";

import { useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { errorMessage, updateFlagConfig } from "@/lib/flag-mutations";
import type { EnvironmentSummary, Flag } from "@/lib/types";
import { Switch } from "@/components/ui/Switch";
import { useMissedFailure } from "@/components/ui/MissedFailures";
import { ErrorNote } from "@/components/ui/Notice";

interface Failure {
  wanted: boolean;
  reason: string;
}

interface FlagToggleProps {
  project: string;
  flag: Flag;
  env: EnvironmentSummary;
  canWrite: boolean;
}

/** Vai numa linha `flex flex-wrap`: o erro ocupa a linha de baixo inteira, sem espremer o nome da flag. */
export function FlagToggle({ project, flag, env, canWrite }: FlagToggleProps) {
  const { mutate } = useSWRConfig();
  const toggle = useRef<HTMLButtonElement>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const enabled = flag.environments[env.key]?.enabled ?? false;
  // Com a flag já no estado pedido, o erro não vale mais: a resposta se perdeu ou outra pessoa fez a mudança.
  const showing = failure && failure.wanted !== enabled ? failure : null;
  const describe = ({ wanted, reason }: Failure) => `Falha ao ${wanted ? "ligar" : "desligar"} a flag ${flag.name} em ${env.name}: ${reason}`;
  const missed = useMissedFailure(showing && describe(showing));

  async function change(next: boolean) {
    // Não usamos `disabled` para o foco do teclado não sumir.
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await updateFlagConfig(mutate, project, flag.key, env.key, { enabled: next });
    } catch (e) {
      const failed = { wanted: next, reason: errorMessage(e) };
      setFailure(failed);
      missed(describe(failed));
    } finally {
      setBusy(false);
    }
  }

  function dismiss() {
    setFailure(null);
    // O botão some junto com o aviso, e o foco iria para o começo da página.
    toggle.current?.focus();
  }

  return (
    <>
      <Switch ref={toggle} checked={enabled} onChange={change} disabled={!canWrite} busy={busy} label={`${flag.name} em ${env.name}`} />
      {showing && (
        <div className="basis-full">
          <ErrorNote onClose={dismiss}>{showing.reason}</ErrorNote>
        </div>
      )}
    </>
  );
}
