"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { deleteFlag, flagsKey, useFlags, useProjects } from "@/lib/api";
import { errorMessage, updateFlagConfig } from "@/lib/flag-mutations";
import { useCanWrite, useEnvChoice, useOnScreen } from "@/lib/hooks";
import { validateRules } from "@/lib/rules";
import type { EnvironmentSummary, Flag, FlagConfig, FlagConfigPatch, Rule } from "@/lib/types";
import { useUnsaved } from "@/lib/unsaved";
import { FlagToggle } from "@/components/flags/FlagToggle";
import { RolloutSlider } from "@/components/flags/RolloutSlider";
import { RulesEditor } from "@/components/flags/RulesEditor";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EnvTabs } from "@/components/ui/EnvTabs";
import { useMissedFailure } from "@/components/ui/MissedFailures";
import { ErrorNote, Loading, NoEnvironments, StaleNote, WarningNote } from "@/components/ui/Notice";

export default function FlagPage() {
  const { project, flag: flagKey } = useParams<{ project: string; flag: string }>();
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const { data: projects, error: projectsError } = useProjects();
  const { data: flags, error } = useFlags(project);
  const canWrite = useCanWrite();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const onScreen = useOnScreen();
  const failed = (reason: string) => `Falha ao apagar a flag ${flagKey}: ${reason}`;
  const missed = useMissedFailure(confirmDelete && deleteError ? failed(deleteError) : null);
  // Um rascunho por ambiente: trocar de aba não apaga a edição.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  const flag = flags?.find((f) => f.key === flagKey);
  // As duas listas não se atualizam juntas: um ambiente apagado pela API some da tela assim que sai de uma delas.
  const environments = (projects?.find((p) => p.key === project)?.environments ?? []).filter((e) => !flag || flag.environments[e.key]);
  const { env, query, choose } = useEnvChoice(environments);
  const unsaved = flag ? environments.map((e) => e.key).filter((key) => Object.keys(drafts[key] ?? NO_EDITS).length > 0) : [];
  useUnsaved(unsaved.length > 0);

  function askDelete() {
    setDeleteError(null);
    setConfirmDelete(true);
  }

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteFlag(project, flagKey);
      await mutate(flagsKey(project));
      if (onScreen.current) router.push(`/p/${project}/flags${query}`);
    } catch (e) {
      setDeleteError(errorMessage(e));
      // O diálogo pode ter sido fechado no meio do pedido, e o motivo aparece nele.
      setConfirmDelete(true);
      setDeleting(false);
      missed(failed(errorMessage(e)));
    }
  }

  // Com dados na tela, uma falha passageira só vira aviso: trocar a página apagaria a edição em andamento.
  if (error && !flags) return <ErrorNote>Não foi possível carregar a flag.</ErrorNote>;
  if (projectsError && !projects) return <ErrorNote>Não foi possível carregar os projetos.</ErrorNote>;
  if (!flags || !projects || (!flag && deleting)) return <Loading />;
  if (!flag) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-700">Flag não encontrada.</p>
        <Link href={`/p/${project}/flags${query}`} className="text-sm font-medium text-emerald-800 underline">
          Voltar para as flags
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href={`/p/${project}/flags${query}`} className="text-sm text-slate-600 hover:underline">
          ← Flags
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 wrap-anywhere">
            <h1 className="text-2xl font-semibold">{flag.name}</h1>
            <p className="font-mono text-sm text-slate-600">{flag.key}</p>
            {flag.description && <p className="mt-2 text-sm text-slate-700">{flag.description}</p>}
          </div>
          <Button variant="danger" disabled={!canWrite} onClick={askDelete}>
            Apagar flag
          </Button>
        </div>
      </div>

      {(error || projectsError) && <StaleNote />}
      {env ? <EnvTabs environments={environments} value={env.key} onChange={choose} unsaved={unsaved} /> : <NoEnvironments />}

      {environments.map((e) => (
        <div key={e.key} hidden={e.key !== env?.key}>
          <ConfigEditor
            project={project}
            flag={flag}
            env={e}
            open={e.key === env?.key}
            config={flag.environments[e.key]}
            canWrite={canWrite}
            draft={drafts[e.key] ?? NO_EDITS}
            setDraft={(next) => setDrafts((all) => ({ ...all, [e.key]: next(all[e.key] ?? NO_EDITS) }))}
          />
        </div>
      ))}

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
          <Button variant="danger" onClick={remove} inactive={deleting}>
            Apagar
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

/** Só o que o usuário mexeu; o resto acompanha o servidor. */
type Draft = Pick<FlagConfigPatch, "rules" | "rolloutPercentage" | "defaultValue">;
const NO_EDITS: Draft = {};

const FIELDS: Record<keyof Draft, string> = {
  rules: "As regras mudaram",
  rolloutPercentage: "O rollout mudou",
  defaultValue: "O valor padrão mudou",
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

interface ConfigEditorProps {
  project: string;
  flag: Flag;
  env: EnvironmentSummary;
  /** Se é o da aba aberta. Os outros ficam montados, para nada da edição se perder, mas escondidos. */
  open: boolean;
  config: FlagConfig;
  canWrite: boolean;
  draft: Draft;
  setDraft: (next: (current: Draft) => Draft) => void;
}

function ConfigEditor({ project, flag, env, open, config, canWrite, draft, setDraft }: ConfigEditorProps) {
  const { mutate } = useSWRConfig();
  const panel = useRef<HTMLDivElement>(null);
  // Como o servidor estava quando a edição começou, para perceber a mudança de outra pessoa.
  const [base, setBase] = useState(config);
  const rules = draft.rules ?? config.rules;
  const rollout = draft.rolloutPercentage ?? config.rolloutPercentage;
  const defaultValue = draft.defaultValue ?? config.defaultValue;
  // O editor de regras guarda o texto localmente. Só o recarregamos sem edição pendente e se as regras forem
  // outras: depois de salvar são as mesmas, e recarregar tiraria o foco de quem já voltou a digitar.
  const serverRules = JSON.stringify(config.rules);
  const [editor, setEditor] = useState({ shows: serverRules, key: 0 });
  if (draft.rules === undefined && editor.shows !== serverRules) setEditor({ shows: serverRules, key: editor.key + 1 });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const validation = validateRules(rules);
  const edited = Object.keys(draft) as (keyof Draft)[];
  const dirty = edited.length > 0;
  // A falha é de salvar esta edição: sem ela, não vale mais.
  if (error && !dirty) setError(null);
  /** Campo editado que outra pessoa mudou para outro valor. Se ela gravou o mesmo que o nosso, não há conflito. */
  const conflict = (now: FlagConfig) => edited.find((field) => !same(base[field], now[field]) && !same(draft[field], now[field]));
  const overtaken = busy ? undefined : conflict(config);

  function edit<K extends keyof Draft>(field: K, value: NonNullable<Draft[K]>) {
    if (draft[field] === undefined) setBase((b) => ({ ...b, [field]: config[field] }));
    setDraft((d) => {
      const next = { ...d };
      // Durante o salvamento, `config` já mostra o que ainda pode falhar.
      if (!busy && same(value, config[field])) delete next[field];
      else next[field] = value;
      return next;
    });
  }

  function editRules(next: Rule[]) {
    setEditor((e) => ({ ...e, shows: JSON.stringify(next) }));
    edit("rules", next);
  }

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      // Com o aviso já na tela, salvar é a decisão de quem está editando.
      if (!overtaken) {
        const fresh = await mutate<Flag[]>(flagsKey(project));
        const now = fresh?.find((f) => f.key === flag.key)?.environments[env.key];
        if (now && conflict(now)) return;
      }
      await updateFlagConfig(mutate, project, flag.key, env.key, draft);
      // O que mudou enquanto salvava continua no rascunho.
      setDraft((d) => Object.fromEntries(Object.entries(d).filter(([field, value]) => !same(value, draft[field as keyof Draft]))));
      setBase((b) => ({ ...b, ...draft }));
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function discard() {
    setDraft(() => NO_EDITS);
    // O botão some junto com o aviso, e o foco iria para o começo da página.
    panel.current?.focus();
  }

  return (
    <div ref={panel} role="group" aria-label={`Configuração em ${env.name}`} tabIndex={-1} className="space-y-6 focus:outline-none">
      <section className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-medium">{config.enabled ? "Ligada" : "Desligada"}</h2>
          <p className="text-sm text-slate-600">
            {config.enabled ? "A flag está avaliando regras e rollout neste ambiente." : "Todos recebem false neste ambiente. O valor padrão só vale com a flag ligada."}
          </p>
        </div>
        {/* Escondido, ele mostraria a falha onde ninguém vê. Fora da tela, ela vai para o aviso do topo. */}
        {open && <FlagToggle project={project} flag={flag} env={env} canWrite={canWrite} />}
      </section>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="font-medium">Regras de público</h2>
        <RulesEditor key={editor.key} rules={rules} onChange={editRules} disabled={!canWrite} />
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
      {overtaken && (
        <WarningNote>
          {FIELDS[overtaken]} enquanto você editava. Salvar substitui a versão da outra pessoa.
          <Button className="mt-2" onClick={discard}>
            Descartar minha edição
          </Button>
        </WarningNote>
      )}
      <div className="flex items-center gap-3">
        <Button variant="primary" disabled={!canWrite} inactive={busy || !dirty || validation !== null} onClick={save}>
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
