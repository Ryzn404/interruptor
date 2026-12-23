"use client";

import { useState } from "react";
import { useSWRConfig } from "swr";
import { createFlag, flagsKey } from "@/lib/api";
import { errorMessage } from "@/lib/flag-mutations";
import { Button, exactText, inputClass } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorNote } from "@/components/ui/Notice";

interface NewFlagDialogProps {
  project: string;
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export function NewFlagDialog({ project, open, onClose, onCreated }: NewFlagDialogProps) {
  const { mutate } = useSWRConfig();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await createFlag(project, {
        key: String(form.get("key")).trim(),
        name: String(form.get("name")).trim(),
        description: String(form.get("description") ?? "").trim(),
      });
      await mutate(flagsKey(project));
      onCreated();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Nova flag">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="flag-key" className="text-sm font-medium text-slate-700">
            Chave
          </label>
          <input
            id="flag-key"
            name="key"
            required
            {...exactText}
            maxLength={64}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            title="Letras minúsculas, números e hífens, como novo-checkout"
            placeholder="novo-checkout"
            className={`${inputClass} mt-1 font-mono`}
          />
          <p className="mt-1 text-xs text-slate-600">Minúsculas, números e hífens. Não muda depois.</p>
        </div>
        <div>
          <label htmlFor="flag-name" className="text-sm font-medium text-slate-700">
            Nome
          </label>
          <input id="flag-name" name="name" required maxLength={120} placeholder="Novo checkout" className={`${inputClass} mt-1`} />
        </div>
        <div>
          <label htmlFor="flag-description" className="text-sm font-medium text-slate-700">
            Descrição
          </label>
          <textarea id="flag-description" name="description" maxLength={500} rows={3} className={`${inputClass} mt-1`} />
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="primary" inactive={busy}>
            {busy ? "Criando…" : "Criar flag"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
