"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { useAudit, useAuditFlags, useEnvironments, useFlags } from "@/lib/api";
import { describeAuditEvent } from "@/lib/audit";
import { Button, inputClass } from "@/components/ui/Button";
import { ErrorNote, Loading, StaleNote } from "@/components/ui/Notice";

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" });

export default function AuditPage() {
  const { project } = useParams<{ project: string }>();
  const [flagKey, setFlagKey] = useState("");
  const { data: flags } = useFlags(project);
  const { data: history = [] } = useAuditFlags(project);
  const { data: environments } = useEnvironments(project);
  const { items, loaded, error, hasMore, loadingMore, loadMore } = useAudit(project, flagKey || undefined);

  const deleted = flags ? [...new Set([...history, flagKey])].filter((key) => key && !flags.some((f) => f.key === key)) : [];
  const envName = (key: string) => environments?.find((e) => e.key === key)?.name;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">Auditoria</h1>
        <div>
          <label htmlFor="flag-filter" className="text-xs font-medium text-slate-700">
            Filtrar por flag
          </label>
          <select id="flag-filter" value={flagKey} onChange={(e) => setFlagKey(e.target.value)} className={`${inputClass} mt-1 min-w-48`}>
            <option value="">Todas as flags</option>
            {flags?.map((f) => (
              <option key={f.key} value={f.key}>
                {f.name}
              </option>
            ))}
            {deleted.map((key) => (
              <option key={key} value={key}>
                {key} (apagada)
              </option>
            ))}
          </select>
        </div>
      </div>

      {!loaded && !error && <Loading />}
      {loaded && items.length === 0 && (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">Nenhum evento registrado.</p>
      )}

      <ol className="space-y-0 border-l-2 border-slate-200 pl-5 wrap-anywhere">
        {items.map((event) => {
          const { title, changes } = describeAuditEvent(event, envName);
          return (
            <li key={event.id} className="relative pb-6">
              <span aria-hidden="true" className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-emerald-600 ring-4 ring-slate-50" />
              <p className="text-sm text-slate-900">
                <span className="font-semibold">{event.actor}</span> {title}
              </p>
              <time dateTime={event.createdAt} className="text-xs text-slate-600">
                {formatDate(event.createdAt)}
              </time>
              {changes.length > 0 && (
                <dl className="mt-2 space-y-1 rounded-md border border-slate-200 bg-white p-3 text-sm">
                  {changes.map((c) => (
                    <div key={c.field} className="flex flex-wrap gap-x-2">
                      <dt className="font-medium text-slate-700">{c.field}:</dt>
                      <dd className="text-slate-700">
                        <span className="text-slate-600 line-through decoration-slate-400">{c.before}</span>
                        <span aria-hidden="true"> → </span>
                        <span className="sr-only"> para </span>
                        <span className="font-medium text-emerald-800">{c.after}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ol>
      {error && (loaded ? <StaleNote /> : <ErrorNote>Não foi possível carregar a auditoria.</ErrorNote>)}
      {hasMore && (
        <Button onClick={loadMore} inactive={loadingMore}>
          {loadingMore ? "Carregando…" : "Carregar mais"}
        </Button>
      )}
    </div>
  );
}
