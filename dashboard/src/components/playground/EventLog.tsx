"use client";

import { ScrollArea } from "@/components/ui/ScrollArea";

export interface LogEntry {
  id: number;
  time: string;
  text: string;
  kind: "info" | "error";
}

export function EventLog({ entries }: { entries: LogEntry[] }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <h2 className="border-b border-slate-200 px-4 py-3 font-medium">Eventos do cliente</h2>
      {entries.length === 0 ? (
        <p className="p-4 text-sm text-slate-600">Nenhum evento ainda.</p>
      ) : (
        <ScrollArea label="Registro de eventos" className="max-h-72">
          <ol className="divide-y divide-slate-100 text-sm">
            {entries.map((e) => (
              <li key={e.id} className="flex gap-3 px-4 py-2">
                <time className="shrink-0 font-mono text-xs text-slate-600">{e.time}</time>
                <span className={`wrap-anywhere ${e.kind === "error" ? "text-red-700" : "text-slate-800"}`}>{e.text}</span>
              </li>
            ))}
          </ol>
        </ScrollArea>
      )}
    </section>
  );
}
