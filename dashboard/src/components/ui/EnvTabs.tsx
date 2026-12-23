"use client";

import { useCentered } from "@/lib/hooks";
import type { EnvironmentSummary } from "@/lib/types";

interface EnvTabsProps {
  environments: EnvironmentSummary[];
  value: string;
  onChange: (key: string) => void;
  /** Ambientes com uma edição não salva. */
  unsaved?: string[];
}

export function EnvTabs({ environments, value, onChange, unsaved = [] }: EnvTabsProps) {
  const chosen = useCentered<HTMLButtonElement>(value);
  return (
    <div role="group" aria-label="Ambiente" className="flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-slate-200)]">
      {environments.map((env) => {
        const selected = env.key === value;
        return (
          <button
            key={env.key}
            ref={selected ? chosen : undefined}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(env.key)}
            className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-emerald-600 ${
              selected ? "border-emerald-600 text-emerald-800" : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            {env.name}{" "}
            {unsaved.includes(env.key) && (
              <>
                <span title="Edição não salva" aria-hidden="true" className="ml-1 inline-block h-2 w-2 rounded-full border border-amber-500 bg-amber-500" />
                <span className="sr-only">(edição não salva)</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
