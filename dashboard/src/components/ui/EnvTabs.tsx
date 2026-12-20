"use client";

import type { EnvironmentSummary } from "@/lib/types";

export function EnvTabs({ environments, value, onChange }: { environments: EnvironmentSummary[]; value: string; onChange: (key: string) => void }) {
  return (
    <div role="tablist" aria-label="Ambiente" className="flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-slate-200)]">
      {environments.map((env) => {
        const selected = env.key === value;
        return (
          <button
            key={env.key}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(env.key)}
            className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-emerald-600 ${
              selected ? "border-emerald-600 text-emerald-800" : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            {env.name}
          </button>
        );
      })}
    </div>
  );
}
