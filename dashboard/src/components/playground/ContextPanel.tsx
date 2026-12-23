"use client";

import { Button, exactText, inputClass } from "@/components/ui/Button";
import { randomUser } from "@/lib/playground";
import type { EnvironmentSummary } from "@/lib/types";

export interface PlaygroundContext {
  userKey: string;
  country: string;
  plan: string;
}

interface ContextPanelProps {
  environments: EnvironmentSummary[];
  env: string;
  onEnvChange: (key: string) => void;
  value: PlaygroundContext;
  onChange: (next: PlaygroundContext) => void;
}

const label = "text-xs font-medium text-slate-700";

export function ContextPanel({ environments, env, onEnvChange, value, onChange }: ContextPanelProps) {
  return (
    <section className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 xl:grid-cols-5">
      <div>
        <label htmlFor="pg-env" className={label}>Ambiente</label>
        <select id="pg-env" value={env} onChange={(e) => onEnvChange(e.target.value)} className={`${inputClass} mt-1 w-full`}>
          {environments.map((e) => (
            <option key={e.key} value={e.key}>{e.name}</option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="pg-user" className={label}>userKey</label>
        <div className="mt-1 flex gap-2">
          <input id="pg-user" {...exactText} value={value.userKey} onChange={(e) => onChange({ ...value, userKey: e.target.value })} className={`${inputClass} min-w-0 flex-1`} />
          <Button className="shrink-0 whitespace-nowrap" onClick={() => onChange({ ...value, userKey: randomUser() })}>Sortear</Button>
        </div>
      </div>
      <div>
        <label htmlFor="pg-country" className={label}>País</label>
        <select id="pg-country" value={value.country} onChange={(e) => onChange({ ...value, country: e.target.value })} className={`${inputClass} mt-1 w-full`}>
          {["BR", "PT", "US", "AR"].map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="pg-plan" className={label}>Plano</label>
        <select id="pg-plan" value={value.plan} onChange={(e) => onChange({ ...value, plan: e.target.value })} className={`${inputClass} mt-1 w-full`}>
          {["free", "pro"].map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      </div>
    </section>
  );
}
