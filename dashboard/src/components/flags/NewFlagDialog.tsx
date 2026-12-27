"use client";

import { useState } from "react";
import { useSWRConfig } from "swr";
import { createFlag, flagsKey } from "@/lib/api";
import { errorMessage } from "@/lib/flag-mutations";
import { Button, exactText, inputClass } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useMissedFailure } from "@/components/ui/MissedFailures";
import { ErrorNote } from "@/components/ui/Notice";

interface NewFlagDialogProps {
  project: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  onCreated: () => void;
}

const BLANK = { key: "", name: "", description: "" };
const failed = (key: string, reason: string) => `Falha ao criar a flag ${key}: ${reason}`;

export function NewFlagDialog({ project, open, setOpen, onCreated }: NewFlagDialogProps) {
  const { mutate } = useSWRConfig();
  const [sent, setSent] = useState(BLANK);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const missed = useMissedFailure(open && error ? failed(sent.key, error) : null);

  /** Fechar não cancela o pedido em andamento: se ele falhar, o diálogo volta com o motivo e com o que foi enviado. */
  function close() {
    setOpen(false);
    if (busy) return;
    setSent(BLANK);
    setError(null);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const flag = {
      key: String(form.get("key")).trim(),
      name: String(form.get("name")).trim(),
      description: String(form.get("description") ?? "").trim(),
    };
    setSent(flag);
    setBusy(true);
    setError(null);
    try {
      await createFlag(project, flag);
      await mutate(flagsKey(project));
      onCreated();
      setOpen(false);
      setSent(BLANK);
    } catch (e) {
      setError(errorMessage(e));
      setOpen(true);
      missed(failed(flag.key, errorMessage(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={close} title="Nova flag">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="flag-key" className="text-sm font-medium text-slate-700">
            Chave
          </label>
          <input
            id="flag-key"
            name="key"
            defaultValue={sent.key}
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
          <input id="flag-name" name="name" defaultValue={sent.name} required maxLength={120} placeholder="Novo checkout" className={`${inputClass} mt-1`} />
        </div>
        <div>
          <label htmlFor="flag-description" className="text-sm font-medium text-slate-700">
            Descrição
          </label>
          <textarea id="flag-description" name="description" defaultValue={sent.description} maxLength={500} rows={3} className={`${inputClass} mt-1`} />
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button onClick={close}>Cancelar</Button>
          <Button type="submit" variant="primary" inactive={busy}>
            {busy ? "Criando…" : "Criar flag"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
