"use client";

import { useRef, useState } from "react";
import { Button, exactText, inputClass } from "@/components/ui/Button";
import { formatValues, OPERATORS, parseValues, validateRule } from "@/lib/rules";
import type { Rule } from "@/lib/types";

interface Row {
  attribute: string;
  operator: string;
  text: string;
  values: string[];
}

const toRow = (r: Rule): Row => ({ attribute: r.attribute, operator: r.operator, text: formatValues(r.values), values: r.values });
const toRule = (r: Row): Rule => ({ attribute: r.attribute.trim(), operator: r.operator, values: r.values });

/** Editor de regras. Mantém o texto digitado localmente; para recarregar de fora, troque a `key`. */
export function RulesEditor({ rules, onChange, disabled }: { rules: Rule[]; onChange: (rules: Rule[]) => void; disabled?: boolean }) {
  const [rows, setRows] = useState<Row[]>(() => rules.map(toRow));
  const addButton = useRef<HTMLButtonElement>(null);

  function update(next: Row[]) {
    setRows(next);
    onChange(next.map(toRule));
  }

  function edit(index: number, change: Partial<Row>) {
    update(
      rows.map((row, i) => {
        if (i !== index) return row;
        const next = { ...row, ...change };
        // Mexer só no atributo mantém os valores como vieram do servidor.
        return change.attribute === undefined ? { ...next, values: parseValues(next.text, next.operator) } : next;
      }),
    );
  }

  function remove(index: number) {
    update(rows.filter((_, i) => i !== index));
    // O botão da última regra some com ela, e o foco iria para o início da página.
    if (index === rows.length - 1) addButton.current?.focus();
  }

  return (
    <div className="space-y-3">
      {rows.length === 0 && <p className="text-sm text-slate-600">Sem regras, o rollout vale para todos os usuários.</p>}
      {rows.map((row, i) => {
        const error = validateRule(toRule(row));
        return (
          <div key={i} role="group" aria-label={`Regra ${i + 1}`} className="@container rounded-lg border border-slate-200 bg-white p-3">
            <div className="grid gap-2 @lg:grid-cols-[1fr_9rem_1.5fr_auto] @lg:items-end">
              <label className="text-xs font-medium text-slate-700">
                Atributo
                <input
                  {...exactText}
                  // Só a regra recém-adicionada nasce sem atributo: ela fica antes do botão, fora do caminho do Tab.
                  autoFocus={row.attribute === ""}
                  className={`${inputClass} mt-1`}
                  value={row.attribute}
                  disabled={disabled}
                  placeholder="country"
                  onChange={(e) => edit(i, { attribute: e.target.value })}
                />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Operador
                <select
                  className={`${inputClass} mt-1`}
                  value={row.operator}
                  disabled={disabled}
                  onChange={(e) => edit(i, { operator: e.target.value })}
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
                  {...exactText}
                  className={`${inputClass} mt-1`}
                  value={row.text}
                  disabled={disabled}
                  placeholder="BR, PT"
                  onChange={(e) => edit(i, { text: e.target.value })}
                />
              </label>
              <Button variant="ghost" className="justify-self-start" disabled={disabled} aria-label={`Remover regra ${i + 1}`} onClick={() => remove(i)}>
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
      <Button ref={addButton} disabled={disabled} inactive={rows.length >= 20} onClick={() => update([...rows, { attribute: "", operator: "equals", text: "", values: [] }])}>
        Adicionar regra
      </Button>
      <p className="text-xs text-slate-600">Separe vários valores por vírgula e ponha entre aspas o valor que tiver vírgula. Todas as regras precisam bater (E).</p>
    </div>
  );
}
