"use client";

import { useState } from "react";
import { Button } from "./Button";

export function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [result, setResult] = useState<string | null>(null);
  return (
    <Button
      aria-live="polite"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setResult("Copiado");
        } catch {
          setResult("Não foi possível copiar");
        }
        setTimeout(() => setResult(null), 1500);
      }}
    >
      {result ?? label}
    </Button>
  );
}
