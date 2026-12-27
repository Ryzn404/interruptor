# interruptor-sdk

SDK TypeScript do [Interruptor](../README.md). Baixa as regras do ambiente uma vez,
avalia as flags localmente (sem ida à rede a cada checagem) e recebe mudanças ao vivo
por SSE, com polling + ETag como reserva. Funciona no Node 18+ e no navegador, sem
dependências. Inclui o hook React `useFlag`.

```ts
import { createClient } from 'interruptor-sdk';

const client = createClient({ sdkKey: process.env.INTERRUPTOR_SDK_KEY!, baseUrl: 'http://localhost:8080' });
await client.ready();

if (client.isEnabled('novo-checkout', { userKey: 'usuario-42', country: 'BR' })) {
  // caminho novo
}

client.on('change', (keys) => console.log('flags alteradas:', keys));
```

```tsx
import { InterruptorProvider, useFlag } from 'interruptor-sdk/react';

function Checkout({ user }: { user: { id: string; country: string } }) {
  const novo = useFlag('novo-checkout', { userKey: user.id, country: user.country });
  return novo ? <NovoCheckout /> : <CheckoutAntigo />;
}

<InterruptorProvider client={client}>
  <Checkout user={user} />
</InterruptorProvider>;
```

| API | O que faz |
|---|---|
| `createClient({ sdkKey, baseUrl, streaming?, pollIntervalMs?, fetch? })` | Cria o cliente e começa a carregar o ruleset |
| `await client.ready()` | Resolve com o primeiro ruleset; rejeita se a primeira carga falhar (chave inválida para de tentar) |
| `client.isEnabled(chave, contexto?, fallback?)` | `true`/`false`, avaliado localmente |
| `client.evaluate(chave, contexto?, fallback?)` | `{ value, reason }` |
| `client.on('change' \| 'error' \| 'connect', fn)` | Assina eventos; devolve a função para cancelar. `connect` avisa que o stream abriu, também depois de uma queda |
| `client.close()` | Fecha o stream e os timers |

No navegador, a aba escondida solta o stream e fica no polling; ao voltar, reconecta na hora.
Entre as janelas visíveis do mesmo site, até quatro ficam com o stream, e as outras, no polling.
Assim, muitas janelas abertas não esgotam as 6 conexões por endereço do HTTP/1.1. Esse limite usa a Web Locks API,
que só existe em HTTPS ou no localhost.

Build com `tsup` (ESM + CJS + tipos). Pronto para `npm publish`, mas não publicado.
