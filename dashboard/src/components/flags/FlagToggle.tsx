"use client";

import { useState } from "react";
import { useSWRConfig } from "swr";
import { errorMessage, updateFlagConfig } from "@/lib/flag-mutations";
import type { EnvironmentSummary, Flag } from "@/lib/types";
import { Switch } from "@/components/ui/Switch";
import { ErrorNote } from "@/components/ui/Notice";

interface FlagToggleProps {
  project: string;
  flag: Flag;
  env: EnvironmentSummary;
  canWrite: boolean;
}

export function FlagToggle({ project, flag, env, canWrite }: FlagToggleProps) {
  const { mutate } = useSWRConfig();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const enabled = flag.environments[env.key]?.enabled ?? false;

  async function change(next: boolean) {
    // Não usamos `disabled` para o foco do teclado não sumir.
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await updateFlagConfig(mutate, project, flag.key, env.key, { enabled: next });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Switch checked={enabled} onChange={change} disabled={!canWrite} busy={busy} label={`${flag.name} em ${env.name}`} />
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}
