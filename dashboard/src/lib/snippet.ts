export interface SnippetOptions {
  sdkKey: string;
  baseUrl: string;
  flagKey: string;
}

const q = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

export function buildSnippet(kind: "node" | "react", { sdkKey, baseUrl, flagKey }: SnippetOptions): string {
  if (kind === "node") {
    return `import { createClient } from 'interruptor-sdk';

const client = createClient({ sdkKey: ${q(sdkKey)}, baseUrl: ${q(baseUrl)} });
await client.ready();

if (client.isEnabled(${q(flagKey)}, { userKey: 'usuario-42' })) {
  // caminho novo
}
`;
  }
  return `import { createClient } from 'interruptor-sdk';
import { InterruptorProvider, useFlag } from 'interruptor-sdk/react';

const client = createClient({ sdkKey: ${q(sdkKey)}, baseUrl: ${q(baseUrl)} });

function Checkout() {
  const enabled = useFlag(${q(flagKey)}, { userKey: 'usuario-42' });
  return enabled ? <NovoCheckout /> : <CheckoutAtual />;
}

export function App() {
  return (
    <InterruptorProvider client={client}>
      <Checkout />
    </InterruptorProvider>
  );
}
`;
}

/** Esconde o miolo da chave: `sdk-prod•••••••••••••••••abcd`. */
export const maskKey = (key: string) => (key.length <= 12 ? "•".repeat(key.length) : `${key.slice(0, 8)}${"•".repeat(16)}${key.slice(-4)}`);
