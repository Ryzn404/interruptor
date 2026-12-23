"use client";

import { bucketOf } from "interruptor-sdk";
import type { EvaluationContext, InterruptorClient, Ruleset } from "interruptor-sdk";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { describeBucket, reasonLabel } from "@/lib/playground";

interface FlagTableProps {
  client: InterruptorClient;
  ruleset: Ruleset | undefined;
  context: EvaluationContext;
}

export function FlagTable({ client, ruleset, context }: FlagTableProps) {
  const flags = ruleset ? Object.values(ruleset.flags).sort((a, b) => a.key.localeCompare(b.key)) : [];
  const userKey = typeof context.userKey === "string" ? context.userKey : "";

  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <h2 className="border-b border-slate-200 px-4 py-3 font-medium">Flags do ambiente</h2>
      {flags.length === 0 ? (
        <p className="p-4 text-sm text-slate-600">{ruleset ? "Nenhuma flag neste projeto ainda." : "Carregando"}</p>
      ) : (
        <ScrollArea label="Tabela de flags">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Flag</th>
                <th scope="col" className="px-4 py-2 font-medium">Valor</th>
                <th scope="col" className="px-4 py-2 font-medium">Motivo</th>
                <th scope="col" className="px-4 py-2 font-medium">Rollout</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {flags.map((f) => {
                const result = client.evaluate(f.key, context, false);
                return (
                  <tr key={f.key}>
                    <th scope="row" className="px-4 py-2 font-mono text-xs font-medium text-slate-900">{f.key}</th>
                    <td className="px-4 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${result.value ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
                        {result.value ? "Ligada" : "Desligada"}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-slate-700">{reasonLabel(result.reason)}</td>
                    <td className="px-4 py-2 text-xs text-slate-600">
                      {userKey ? describeBucket(bucketOf(f.key, userKey), f.rolloutPercentage) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollArea>
      )}
    </section>
  );
}
