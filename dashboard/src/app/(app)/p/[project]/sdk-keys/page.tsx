"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { rotateSdkKey, useEnvironments, useFlags } from "@/lib/api";
import { errorMessage } from "@/lib/flag-mutations";
import { useCanWrite, useEnvChoice } from "@/lib/hooks";
import { PUBLIC_API_URL } from "@/lib/public-url";
import { maskKey } from "@/lib/snippet";
import { SnippetBlock } from "@/components/sdk-keys/SnippetBlock";
import type { Environment } from "@/lib/types";
import { Button, inputClass } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Dialog } from "@/components/ui/Dialog";
import { EnvTabs } from "@/components/ui/EnvTabs";
import { useMissedFailure } from "@/components/ui/MissedFailures";
import { ErrorNote, Loading, NoEnvironments, StaleNote } from "@/components/ui/Notice";

export default function SdkKeysPage() {
  const { project } = useParams<{ project: string }>();
  const { data: environments, error } = useEnvironments(project);
  const { env, choose } = useEnvChoice(environments ?? []);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold">Chaves de SDK</h1>
      {error && (environments ? <StaleNote /> : <ErrorNote>Não foi possível carregar os ambientes.</ErrorNote>)}
      {!environments && !error && <Loading />}
      {environments && env && (
        <>
          <EnvTabs environments={environments} value={env.key} onChange={choose} />
          <KeyPanel key={env.key} project={project} env={env} />
        </>
      )}
      {environments && !env && <NoEnvironments />}
    </div>
  );
}

function KeyPanel({ project, env }: { project: string; env: Environment }) {
  const { mutate } = useSWRConfig();
  const canWrite = useCanWrite();
  const { data: flags } = useFlags(project);
  const [visible, setVisible] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const failed = (reason: string) => `Falha ao girar a chave de ${env.name}: ${reason}`;
  const missed = useMissedFailure(confirm && error ? failed(error) : null);
  const [kind, setKind] = useState<"node" | "react">("node");
  const [flagKey, setFlagKey] = useState("");

  // A escolhida pode ter sido apagada em outra tela.
  const selectedFlag = (flags?.find((f) => f.key === flagKey) ?? flags?.[0])?.key ?? "minha-flag";

  function askRotate() {
    setError(null);
    setConfirm(true);
  }

  async function rotate() {
    if (rotating) return;
    setRotating(true);
    setError(null);
    try {
      await rotateSdkKey(project, env.key);
      await mutate(`admin/projects/${project}/environments`);
      setConfirm(false);
    } catch (e) {
      setError(errorMessage(e));
      // O diálogo pode ter sido fechado no meio do pedido, e o motivo aparece nele.
      setConfirm(true);
      missed(failed(errorMessage(e)));
    } finally {
      setRotating(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="font-medium wrap-anywhere">Chave de SDK de {env.name}</h2>
        <code className="block break-all rounded-md bg-slate-100 px-3 py-2 font-mono text-sm text-slate-900" data-testid="sdk-key">
          {visible ? env.sdkKey : maskKey(env.sdkKey)}
        </code>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setVisible((v) => !v)}>
            {visible ? "Ocultar" : "Mostrar"}
          </Button>
          <CopyButton text={env.sdkKey} label="Copiar chave" />
          <Button variant="danger" disabled={!canWrite} onClick={askRotate}>
            Girar chave
          </Button>
        </div>
        <p className="text-xs text-slate-600">Versão do ruleset: {env.version}. {canWrite ? "" : "Só administradores podem girar a chave."}</p>
      </section>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-medium">Como usar</h2>
          <div>
            <label htmlFor="snippet-flag" className="text-xs font-medium text-slate-700">
              Flag do exemplo
            </label>
            <select id="snippet-flag" value={selectedFlag} onChange={(e) => setFlagKey(e.target.value)} className={`${inputClass} mt-1`}>
              {flags?.length ? (
                flags.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.key}
                  </option>
                ))
              ) : (
                <option value="minha-flag">minha-flag</option>
              )}
            </select>
          </div>
        </div>
        <div role="group" aria-label="Linguagem" className="flex gap-1 border-b border-slate-200">
          {(["node", "react"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-emerald-600 ${
                kind === k ? "border-emerald-600 text-emerald-800" : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              {k === "node" ? "Node" : "React"}
            </button>
          ))}
        </div>
        <SnippetBlock kind={kind} sdkKey={env.sdkKey} baseUrl={PUBLIC_API_URL} flagKey={selectedFlag} revealed={visible} />
        {!visible && <p className="text-xs text-slate-600">A chave no código está mascarada. Clique em Mostrar para vê-la; Copiar código sempre copia com a chave real.</p>}
      </section>

      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Girar chave de SDK?">
        <p className="text-sm text-slate-700">
          A chave atual de <strong>{env.name}</strong> deixa de funcionar na hora. Aplicações que a usam precisam receber a nova chave.
        </p>
        {error && (
          <div className="mt-3">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setConfirm(false)}>Cancelar</Button>
          <Button variant="danger" onClick={rotate} inactive={rotating}>
            Girar chave
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
