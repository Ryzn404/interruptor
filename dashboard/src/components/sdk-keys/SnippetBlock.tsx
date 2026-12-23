"use client";

import { buildSnippet, maskKey } from "@/lib/snippet";
import { CopyButton } from "@/components/ui/CopyButton";
import { ScrollArea } from "@/components/ui/ScrollArea";

interface SnippetBlockProps {
  kind: "node" | "react";
  sdkKey: string;
  baseUrl: string;
  flagKey: string;
  /** Com `false`, o código exibido traz a chave mascarada; o botão de copiar usa sempre a real. */
  revealed: boolean;
}

export function SnippetBlock({ kind, sdkKey, baseUrl, flagKey, revealed }: SnippetBlockProps) {
  const real = buildSnippet(kind, { sdkKey, baseUrl, flagKey });
  const shown = revealed ? real : buildSnippet(kind, { sdkKey: maskKey(sdkKey), baseUrl, flagKey });
  return (
    <>
      <ScrollArea label="Código de exemplo" className="rounded-md bg-slate-900">
        <pre className="w-max min-w-full p-4 text-xs leading-relaxed text-slate-100">
          <code>{shown}</code>
        </pre>
      </ScrollArea>
      <CopyButton text={real} label="Copiar código" />
    </>
  );
}
