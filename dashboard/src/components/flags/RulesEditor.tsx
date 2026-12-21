"use client";

import { useState } from "react";
import { Button, inputClass } from "@/components/ui/Button";
import { OPERATORS, parseValues, validateRule } from "@/lib/rules";
import type { Rule } from "@/lib/types";

interface Row {
  attribute: string;
  operator: string;
  text: string;
  values: string[];
}

const toRow = (r: Rule): Row => ({ attribute: r.attribute, operator: r.operator, text: r.values.join(", "), values: r.values });
const toRule = (r: Row): Rule => ({ attribute: r.attribute.trim(), operator: r.operator, values: r.values });

/** Editor de regras. Mantém o texto digitado localmente; para recarregar de fora, troque a `key`. */
export function RulesEditor({ rules, onChange, disabled }: { rules: Rule[]; onChange: (rules: Rule[]) => void; disabled?: boolean }) {
  const [rows, setRows] = useState<Row[]>(() => rules.map(toRow));

  function update(next: Row[]) {
    setRows(next);
    onChange(next.map(toRule));
  }

  return (
    <div className="space-y-3">
      {rows.length === 0 && <p className="text-sm text-slate-600">Sem regras, o rollout vale para todos os usuários.</p>}
      {rows.map((row, i) => {
        const error = validateRule(toRule(row));
        return (
          <div key={i} className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="grid gap-2 sm:grid-cols-[1fr_9rem_1.5fr_auto] sm:items-end">
              <label className="text-xs font-medium text-slate-700">
                Atributo
                <input
                  className={`${inputClass} mt-1`}
                  value={row.attribute}
                  disabled={disabled}
                  placeholder="country"
                  onChange={(e) => update(rows.map((r, j) => (j === i ? { ...r, attribute: e.target.value } : r)))}
                />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Operador
                <select
                  className={`${inputClass} mt-1`}
                  value={row.operator}
                  disabled={disabled}
                  onChange={(e) => update(rows.map((r, j) => (j === i ? { ...r, operator: e.target.value } : r)))}
                >
                  {OPERATORS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-700">
                Valores
                <input
                  className={`${inputClass} mt-1`}
                  value={row.text}
                  disabled={disabled}
                  placeholder="BR, PT"
                  onChange={(e) => update(rows.map((r, j) => (j === i ? { ...r, text: e.target.value, values: parseValues(e.target.value) } : r)))}
                />
              </label>
              <Button variant="ghost" disabled={disabled} aria-label={`Remover regra ${i + 1}`} onClick={() => update(rows.filter((_, j) => j !== i))}>
                Remover
              </Button>
            </div>
            {error && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {error}
              </p>
            )}
          </div>
        );
      })}
      <Button disabled={disabled || rows.length >= 20} onClick={() => update([...rows, { attribute: "", operator: "equals", text: "", values: [] }])}>
        Adicionar regra
      </Button>
      <p className="text-xs text-slate-600">Separe vários valores por vírgula. Todas as regras precisam bater (E).</p>
    </div>
  );
}
