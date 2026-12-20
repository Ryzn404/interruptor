"use client";

import { createClient } from "interruptor-sdk";
import type { InterruptorClient, Ruleset } from "interruptor-sdk";
import { InterruptorProvider } from "interruptor-sdk/react";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ContextPanel, type PlaygroundContext } from "@/components/playground/ContextPanel";
import { EventLog, type LogEntry } from "@/components/playground/EventLog";
import { FlagTable } from "@/components/playground/FlagTable";
import { StorePreview } from "@/components/playground/StorePreview";
import { ErrorNote, Loading } from "@/components/ui/Notice";
import { useEnvironments } from "@/lib/api";
import { describeChange } from "@/lib/playground";

const BASE_URL = process.env.NEXT_PUBLIC_INTERRUPTOR_API_URL ?? "http://localhost:8080";
const MAX_EVENTS = 20;

const timeNow = () => new Date().toLocaleTimeString("pt-BR");

export default function PlaygroundPage() {
  const { project } = useParams<{ project: string }>();
  const { data: environments, error } = useEnvironments(project);
  const [envChoice, setEnvChoice] = useState<string | null>(null);
  const [user, setUser] = useState<PlaygroundContext>({ userKey: "usuario-42", country: "BR", plan: "free" });
  const [client, setClient] = useState<InterruptorClient | null>(null);
  const [ruleset, setRuleset] = useState<Ruleset | undefined>();
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const nextId = useRef(0);

  const env = useMemo(() => {
    if (!environments?.length) return undefined;
    return (
      environments.find((e) => e.key === envChoice) ??
      environments.find((e) => e.key === "production") ??
      environments[environments.length - 1]
    );
  }, [environments, envChoice]);
  const envKey = env?.key;
  const envName = env?.name;
  const sdkKey = env?.sdkKey;

  useEffect(() => {
    if (!sdkKey) return;
    const log = (text: string, kind: LogEntry["kind"] = "info") =>
      setEntries((prev) => [{ id: nextId.current++, time: timeNow(), text, kind }, ...prev].slice(0, MAX_EVENTS));

    const next = createClient({ sdkKey, baseUrl: BASE_URL });
    let first = true;
    const offChange = next.on("change", (keys) => {
      const current = next.getRuleset();
      if (!current) return;
      setRuleset(current);
      log(describeChange(current.version, keys, first, Object.keys(current.flags).length));
      first = false;
    });
    const offError = next.on("error", (e) => log(`Erro: ${e.message}`, "error"));
    // Expor o cliente recém-criado (recurso externo) ao resto da página.
    setClient(next);
    log(`Conectando ao ambiente ${envName}`);

    return () => {
      offChange();
      offError();
      next.close();
    };
    // envName só entra no texto do log; a conexão depende da chave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sdkKey]);

  const context = useMemo(() => ({ userKey: user.userKey || undefined, country: user.country, plan: user.plan }), [user]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <h1 className="text-2xl font-semibold">Playground</h1>
      <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
        Abra Flags em outra aba e mude algo: a loja muda na hora, sem recarregar.
      </p>
      {error && <ErrorNote>Não foi possível carregar os ambientes.</ErrorNote>}
      {!environments && !error && <Loading />}
      {environments && envKey && (
        <ContextPanel environments={environments} env={envKey} onEnvChange={setEnvChoice} value={user} onChange={setUser} />
      )}
      {client && (
        <InterruptorProvider client={client}>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <StorePreview context={context} />
            <div className="space-y-5">
              <EventLog entries={entries} />
            </div>
          </div>
          <FlagTable client={client} ruleset={ruleset?.environment === envKey ? ruleset : undefined} context={context} />
        </InterruptorProvider>
      )}
    </div>
  );
}
