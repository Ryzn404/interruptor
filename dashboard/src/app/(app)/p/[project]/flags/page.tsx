"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useFlags, useProjects } from "@/lib/api";
import { useCanWrite, useEnvChoice } from "@/lib/hooks";
import { FlagToggle } from "@/components/flags/FlagToggle";
import { NewFlagDialog } from "@/components/flags/NewFlagDialog";
import { Button, inputClass } from "@/components/ui/Button";
import { EnvTabs } from "@/components/ui/EnvTabs";
import { ErrorNote, Loading, NoEnvironments, StaleNote } from "@/components/ui/Notice";

/** "Promoção" e "promocao" são a mesma busca. */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export default function FlagsPage() {
  const { project } = useParams<{ project: string }>();
  const { data: projects, error: projectsError } = useProjects();
  const { data: flags, error } = useFlags(project);
  const canWrite = useCanWrite();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const environments = projects?.find((p) => p.key === project)?.environments ?? [];
  const { env, query: envQuery, choose } = useEnvChoice(environments);
  const term = fold(query.trim());
  const visible = (flags ?? []).filter((f) => f.key.includes(term) || fold(f.name).includes(term));

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Flags</h1>
        <Button variant="primary" disabled={!canWrite} onClick={() => setCreating(true)}>
          Nova flag
        </Button>
      </div>

      {env && <EnvTabs environments={environments} value={env.key} onChange={choose} />}
      {projects && !env && <NoEnvironments />}

      <div>
        <label htmlFor="busca" className="sr-only">
          Buscar flags
        </label>
        <input id="busca" type="search" placeholder="Buscar por nome ou chave" value={query} onChange={(e) => setQuery(e.target.value)} className={inputClass} />
      </div>

      {projectsError && !projects && <ErrorNote>Não foi possível carregar os projetos.</ErrorNote>}
      {error && !flags && <ErrorNote>Não foi possível carregar as flags.</ErrorNote>}
      {(error || projectsError) && flags && projects && <StaleNote />}
      {((!flags && !error) || (!projects && !projectsError)) && <Loading />}
      {flags && visible.length === 0 && (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          {flags.length === 0 ? "Nenhuma flag neste projeto ainda." : "Nenhuma flag encontrada para essa busca."}
        </p>
      )}

      {env && visible.length > 0 && (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {visible.map((flag) => {
            const config = flag.environments[env.key];
            return (
              <li key={flag.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <Link
                    href={`/p/${project}/flags/${flag.key}${envQuery}`}
                    className="font-medium text-slate-900 hover:underline focus-visible:outline-2 focus-visible:outline-emerald-600"
                  >
                    {flag.name}
                  </Link>
                  <p className="truncate font-mono text-xs text-slate-600">{flag.key}</p>
                  {config && (
                    <p className="mt-1 text-xs text-slate-600">
                      {config.enabled ? <span className="font-medium text-emerald-800">Ligada</span> : "Desligada"}
                      {" · "}
                      {config.rolloutPercentage}%{" · "}
                      {config.rules.length === 0 ? "sem regras" : `${config.rules.length} ${config.rules.length === 1 ? "regra" : "regras"}`}
                    </p>
                  )}
                </div>
                {config && <FlagToggle key={env.key} project={project} flag={flag} env={env} canWrite={canWrite} />}
              </li>
            );
          })}
        </ul>
      )}

      {/* Com a busca ativa, a flag nova podia não aparecer na lista. */}
      {creating && <NewFlagDialog project={project} open={creating} onClose={() => setCreating(false)} onCreated={() => setQuery("")} />}
    </div>
  );
}
