"use client";

import { useState } from "react";
import { useSWRConfig } from "swr";
import { errorMessage, updateFlagConfig } from "@/lib/flag-mutations";
import type { Flag } from "@/lib/types";
import { Switch } from "@/components/ui/Switch";
import { ErrorNote } from "@/components/ui/Notice";

export function FlagToggle({ project, flag, env, canWrite }: { project: string; flag: Flag; env: string; canWrite: boolean }) {
  const { mutate } = useSWRConfig();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const enabled = flag.environments[env]?.enabled ?? false;

  async function change(next: boolean) {
    // Não usamos `disabled` para o foco do teclado não sumir.
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await updateFlagConfig(mutate, project, flag.key, env, { enabled: next });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Switch checked={enabled} onChange={change} disabled={!canWrite} busy={busy} label={`${flag.name} em ${env}`} />
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}
