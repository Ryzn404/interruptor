"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { deleteFlag, flagsKey, useFlags, useProjects } from "@/lib/api";
import { errorMessage, updateFlagConfig } from "@/lib/flag-mutations";
import { useCanWrite } from "@/lib/hooks";
import { validateRules } from "@/lib/rules";
import type { Flag, FlagConfig, FlagConfigPatch } from "@/lib/types";
import { FlagToggle } from "@/components/flags/FlagToggle";
import { RolloutSlider } from "@/components/flags/RolloutSlider";
import { RulesEditor } from "@/components/flags/RulesEditor";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EnvTabs } from "@/components/ui/EnvTabs";
import { ErrorNote, Loading } from "@/components/ui/Notice";

export default function FlagPage() {
  const { project, flag: flagKey } = useParams<{ project: string; flag: string }>();
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { data: projects, error: projectsError } = useProjects();
  const { data: flags, error } = useFlags(project);
  const canWrite = useCanWrite();
  const [envChoice, setEnvChoice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const environments = projects?.find((p) => p.key === project)?.environments ?? [];
  const env = envChoice ?? environments[0]?.key;
  const flag = flags?.find((f) => f.key === flagKey);
  const config = env ? flag?.environments[env] : undefined;

  async function remove() {
    setDeleteError(null);
    try {
      await deleteFlag(project, flagKey);
      await mutate(flagsKey(project));
      router.push(`/p/${project}/flags`);
    } catch (e) {
      setDeleteError(errorMessage(e));
    }
  }

  if (error) return <ErrorNote>Não foi possível carregar a flag.</ErrorNote>;
  if (projectsError) return <ErrorNote>Não foi possível carregar os projetos.</ErrorNote>;
  if (!flags || !projects) return <Loading />;
  if (!flag) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-700">Flag não encontrada.</p>
        <Link href={`/p/${project}/flags`} className="text-sm font-medium text-emerald-800 underline">
          Voltar para as flags
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href={`/p/${project}/flags`} className="text-sm text-slate-600 hover:underline">
          ← Flags
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold">{flag.name}</h1>
            <p className="font-mono text-sm text-slate-600">{flag.key}</p>
            {flag.description && <p className="mt-2 text-sm text-slate-700">{flag.description}</p>}
          </div>
          <Button variant="danger" disabled={!canWrite} onClick={() => setConfirmDelete(true)}>
            Apagar flag
          </Button>
        </div>
      </div>

      {environments.length > 0 && env && <EnvTabs environments={environments} value={env} onChange={setEnvChoice} />}

      {env && config && (
        <ConfigEditor
          key={env}
          project={project}
          flag={flag}
          env={env}
          config={config}
          canWrite={canWrite}
        />
      )}

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Apagar flag?">
        <p className="text-sm text-slate-700">
          A flag <span className="font-mono">{flag.key}</span> será apagada de todos os ambientes. Isso não pode ser desfeito.
        </p>
        {deleteError && (
          <div className="mt-3">
            <ErrorNote>{deleteError}</ErrorNote>
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setConfirmDelete(false)}>Cancelar</Button>
          <Button variant="danger" onClick={remove}>
            Apagar
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

type Draft = Pick<FlagConfigPatch, "rules" | "rolloutPercentage" | "defaultValue">;

function ConfigEditor({ project, flag, env, config, canWrite }: { project: string; flag: Flag; env: string; config: FlagConfig; canWrite: boolean }) {
  const { mutate } = useSWRConfig();
  // Só guardamos o que o usuário mexeu; o resto acompanha o servidor.
  const [draft, setDraft] = useState<Draft>({});
  const rules = draft.rules ?? config.rules;
  const rollout = draft.rolloutPercentage ?? config.rolloutPercentage;
  const defaultValue = draft.defaultValue ?? config.defaultValue;
  // O editor de regras guarda o texto localmente: só o recarregamos enquanto não há edição.
  const serverRules = JSON.stringify(config.rules);
  const [rulesKey, setRulesKey] = useState(serverRules);
  if (draft.rules === undefined && rulesKey !== serverRules) setRulesKey(serverRules);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const validation = validateRules(rules);
  const dirty = Object.keys(draft).length > 0;

  function edit<K extends keyof Draft>(field: K, value: NonNullable<Draft[K]>) {
    setDraft((d) => {
      const next = { ...d };
      if (JSON.stringify(value) === JSON.stringify(config[field])) delete next[field];
      else next[field] = value;
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await updateFlagConfig(mutate, project, flag.key, env, draft);
      setDraft({});
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4">
        <div>
          <h2 className="font-medium">{config.enabled ? "Ligada" : "Desligada"}</h2>
          <p className="text-sm text-slate-600">
            {config.enabled ? "A flag está avaliando regras e rollout neste ambiente." : "Todos recebem false neste ambiente. O valor padrão só vale com a flag ligada."}
          </p>
        </div>
        <FlagToggle project={project} flag={flag} env={env} canWrite={canWrite} />
      </section>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="font-medium">Regras de público</h2>
        <RulesEditor key={rulesKey} rules={rules} onChange={(r) => edit("rules", r)} disabled={!canWrite} />
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 font-medium">Rollout</h2>
        <RolloutSlider value={rollout} onChange={(v) => edit("rolloutPercentage", v)} hasRules={rules.length > 0} disabled={!canWrite} />
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="font-medium">Valor padrão</h2>
        <p className="mt-1 text-sm text-slate-700">Quem não bate as regras recebe: {String(defaultValue)}</p>
        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={defaultValue}
            disabled={!canWrite}
            onChange={(e) => edit("defaultValue", e.target.checked)}
            className="h-4 w-4 accent-emerald-600"
          />
          Valor padrão verdadeiro
        </label>
      </section>

      {error && <ErrorNote>{error}</ErrorNote>}
      {validation && dirty && <ErrorNote>{validation}</ErrorNote>}
      <div className="flex items-center gap-3">
        <Button variant="primary" disabled={!canWrite || busy || !dirty || validation !== null} onClick={save}>
          {busy ? "Salvando…" : "Salvar"}
        </Button>
        {saved && !dirty && (
          <span role="status" className="text-sm text-emerald-800">
            Alterações salvas.
          </span>
        )}
      </div>
    </div>
  );
}
