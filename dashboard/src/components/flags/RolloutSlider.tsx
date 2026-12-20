"use client";

import { useId } from "react";

export function RolloutSlider({
  value,
  onChange,
  hasRules,
  disabled,
}: {
  value: number;
  onChange: (value: number) => void;
  hasRules: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-slate-800">
        {hasRules ? `Liberar para ${value}% de quem bate as regras` : `${value}% dos usuários`}
      </label>
      <div className="mt-2 flex items-center gap-3">
        <input
          id={id}
          type="range"
          min={0}
          max={100}
          step={1}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-2 w-full cursor-pointer accent-emerald-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600 disabled:cursor-not-allowed"
        />
        <span className="w-12 text-right text-sm tabular-nums text-slate-700">{value}%</span>
      </div>
    </div>
  );
}
