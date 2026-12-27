# Interruptor

Feature flags com servidor Java, SDK TypeScript e painel Next.js. Ligue, desligue e libere funcionalidades aos poucos, sem novo deploy.

[![CI](https://github.com/Ryzn404/interruptor/actions/workflows/ci.yml/badge.svg)](https://github.com/Ryzn404/interruptor/actions/workflows/ci.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](LICENSE)

[English version](README.en.md)

<img src="docs/prints/playground-ao-vivo.svg" width="100%" alt="Demo em 3 quadros: a loja de exemplo; a flag Frete grátis ligada no painel; a loja recebendo a mudança por SSE, sem recarregar a página">

## O problema

Times precisam de três coisas que um deploy não resolve bem:

- ligar e desligar uma funcionalidade sem publicar uma nova versão;
- liberar para uma porcentagem dos usuários, ou só para um público (país, plano);
- saber quem mudou o quê, e quando.

O Interruptor resolve isso com um servidor que guarda as regras, um SDK que avalia as flags dentro do app e um painel para operar tudo.

## O que tem aqui

- **Servidor Java 21 + Spring Boot 4.2.** API admin com JWT, papéis ADMIN e VIEWER e limite de senhas erradas, auditoria de cada mudança e API de cliente com chave de SDK, ETag e SSE.
- **SDK TypeScript `interruptor-sdk`.** Avalia localmente e recebe mudanças por SSE, com polling + ETag de reserva. Funciona em Node e no navegador, tem o hook React `useFlag` e sai em ESM + CJS (tsup). Está pronto para o npm, mas não foi publicado.
- **Painel Next.js 16 + Tailwind.** Flags por ambiente com interruptores otimistas, editor de regras e rollout, linha do tempo de auditoria, chaves de SDK com trecho de código e um Playground.
- **`conformance/cases.json`.** As suítes Java e TypeScript rodam exatamente os mesmos casos. Se as duas linguagens discordarem, o CI quebra.

## Prints

| | |
|---|---|
| ![Flags](docs/prints/flags.jpg)<br>Flags por ambiente, com interruptores. | ![Regras](docs/prints/regras.jpg)<br>Editor de regras e rollout. |
| ![Auditoria](docs/prints/auditoria.jpg)<br>Linha do tempo de auditoria. | ![Chaves de SDK](docs/prints/chaves-sdk.jpg)<br>Chaves de SDK com trecho de código. |
| ![Playground antes](docs/prints/playground-antes.jpg)<br>Playground: loja antes da mudança. | ![Playground depois](docs/prints/playground-depois.jpg)<br>Playground: a loja já mudou, sem recarregar. |

## Como rodar

Requisitos: JDK 21 e Node 24+ (desenvolvido com Node 26).

```bash
cd server && ./mvnw spring-boot:run   # terminal 1: API em http://localhost:8080, com dados de exemplo
npm install                           # terminal 2, na raiz do repo
npm run dev                           # painel em http://localhost:3000
```

- Logins, só no profile dev: `admin` / `admin123` (ADMIN) e `leitor` / `leitor123` (VIEWER).
- No PowerShell 7 os mesmos comandos funcionam (`./mvnw` chama o `mvnw.cmd`). No Windows PowerShell 5.1, que não tem `&&`, use `cd server; ./mvnw spring-boot:run`.
- O dev usa H2 em arquivo (`server/data/`). Apagar essa pasta recria os dados de exemplo.
- Para ver a mágica: abra o Playground numa aba e Flags em outra, mude algo e veja a loja mudar.
- No celular, na mesma rede: abra o endereço `Network` que o `npm run dev` mostra.

Opcional, com Docker: defina `INTERRUPTOR_JWT_SECRET` (32+ caracteres) e `INTERRUPTOR_ADMIN_PASSWORD` e rode `docker compose up --build`. Isso sobe PostgreSQL 17 e o servidor no profile prod.

## Arquitetura

```mermaid
flowchart LR
    B["Navegador (painel)"] -->|"/api/session, /api/backend/*<br>cookie httpOnly"| N["Route handlers do Next"]
    N -->|"/api/auth/**, /api/admin/**<br>Bearer JWT"| A["API admin"]
    P["Playground e apps com o SDK"] -->|"X-SDK-Key<br>/ruleset (ETag), /evaluate, /stream (SSE)"| C["API de cliente"]
    subgraph S["Servidor Java"]
        A --> V["Serviços<br>versão +1 e auditoria<br>na mesma transação"]
        V -->|"depois do commit"| R["StreamRegistry"]
        R -->|"event: version"| C
    end
    V --> D[("H2 ou PostgreSQL<br>Flyway")]
    C --> D
```

Cada mudança incrementa a versão do ambiente com um UPDATE atômico e grava a auditoria na mesma transação. Só depois do commit sai um evento, e o `StreamRegistry` avisa por SSE os clientes daquele ambiente.

## Como a avaliação funciona

| Ordem | Situação | Resultado | Motivo |
|---|---|---|---|
| 1 | Flag inexistente | fallback | `FLAG_NOT_FOUND` |
| 2 | Flag desligada | `false` | `DISABLED` |
| 3 | Alguma regra falha (as regras combinam com E) | valor padrão | `TARGETING_MISS` |
| 4 | Dentro do rollout | `true` | `IN_ROLLOUT` |
| 5 | Senão | `false` | `OUT_OF_ROLLOUT` |

**Rollout:** `murmur3_x86_32(UTF-8 de "flagKey:userKey", seed 0) % 100 < porcentagem`. 100% libera todos e 0% ninguém. Sem `userKey`, o usuário fica fora. O mesmo usuário cai sempre no mesmo grupo.

**Operadores:** `equals`, `in`, `contains` (só texto), `greaterThan` e `lessThan` (numéricos; texto que não é número não bate). Atributo ausente ou operador desconhecido nunca bate.

## Conformidade entre linguagens

O servidor e o SDK implementam o mesmo motor, cada um na sua linguagem. Para garantir que não divergem, `conformance/cases.json` traz:

- 11 vetores publicados de MurmurHash3 (incluindo UTF-8 multibyte);
- 11 buckets (grupos de pares flag + usuário), um deles com um emoji cortado ao meio, que Java e JavaScript codificam de jeitos diferentes por padrão;
- 48 casos de avaliação.

O `ConformanceTest` (JUnit, `@TestFactory`) e o `conformance.test.ts` (Vitest) leem o mesmo arquivo, e o CI roda os dois. Mudou a regra? Mude o arquivo, e as duas implementações precisam concordar.

## API

**Cliente**, com o cabeçalho `X-SDK-Key`:

- `GET /api/client/ruleset`: o ETag é a versão do ambiente. `If-None-Match` igual dá 304.
- `POST /api/client/evaluate` com `{context, flagKeys?}` devolve `{environment, version, results}`.
- `GET /api/client/stream`: SSE com `event: version` ao conectar e a cada mudança, e um comentário a cada 20 s.
- CORS aberto, sem credenciais, expondo o `ETag`.

**Admin**, com JWT:

- Login: `POST /api/auth/login` e `GET /api/auth/me`. Senhas erradas demais dão 429 com `Retry-After`.
- Projetos: `/api/admin/projects`.
- Ambientes: `/api/admin/projects/{projeto}/environments`, mais `POST .../environments/{env}/sdk-key` para girar a chave.
- Flags: `/api/admin/projects/{projeto}/flags`, mais `PATCH .../flags/{flag}/environments/{env}`.
- Auditoria: `/api/admin/projects/{projeto}/audit?flagKey=&before=&size=`, em que `before` é o `id` do último evento visto. `/audit/flags` lista as flags que têm histórico, inclusive as apagadas. `/api/admin/audit`, só ADMIN, mostra tudo, inclusive projetos apagados e usuários criados.
- Usuários: `/api/admin/users`, só ADMIN.
- GET exige ADMIN ou VIEWER, e mudanças exigem ADMIN. Os erros saem em `application/problem+json`, com mensagens em português, e um campo desconhecido ou de tipo errado dá 400 dizendo qual é.

## Usando o SDK

```ts
import { createClient } from 'interruptor-sdk';

const client = createClient({ sdkKey: 'sua-chave', baseUrl: 'http://localhost:8080' });
await client.ready();

if (client.isEnabled('novo-checkout', { userKey: 'usuario-42', country: 'BR' })) {
  // caminho novo
}

client.on('change', (keys) => console.log('mudaram:', keys));
```

Em React:

```tsx
import { InterruptorProvider, useFlag } from 'interruptor-sdk/react';

function Frete() {
  const freteGratis = useFlag('frete-gratis', { userKey: 'usuario-42' });
  return freteGratis ? <p>Frete grátis</p> : null;
}

// <InterruptorProvider client={client}><Frete /></InterruptorProvider>
```

O que acontece por baixo, em `sdk-js/src/client.ts`:

- O SDK busca o ruleset e avalia as flags localmente, sem rede a cada checagem.
- O stream SSE usa `fetch`, e não `EventSource`, para poder mandar o cabeçalho `X-SDK-Key`.
- Se o stream cai, entra polling a cada 30 s com ETag, e o SDK tenta reconectar com backoff de 1 s a 30 s, com sorteio para os clientes não voltarem todos no mesmo instante. 50 s sem nenhum byte também contam como queda (o servidor manda um ping a cada 20 s).
- No navegador, a aba escondida solta o stream e fica no polling; ao voltar, reconecta na hora. Entre as janelas visíveis do mesmo site, até quatro ficam com o stream, e as outras, no polling. Em HTTP/1.1 o navegador só abre 6 conexões por endereço, e sem isso a sexta janela pararia as atualizações de todas.
- Uma busca do ruleset que falha é repetida com backoff, mesmo com o stream conectado.
- 401 e 403 (chave inválida ou girada) chegam ao listener `error`, rejeitam `ready()` e param o cliente.
- `close()` encerra o stream e os timers.

## Testes

| Parte | Testes | Ferramentas |
|---|---|---|
| Servidor | 196 | JUnit 5, AssertJ, MockMvc, H2 |
| SDK | 113 | Vitest, fetch falso e timers falsos |
| Painel | 205 | Vitest + Testing Library |

```bash
cd server && ./mvnw test
npm test
```

O CI (GitHub Actions) tem 3 jobs: servidor (os testes no H2 e, de novo, no PostgreSQL); Node (lint, typecheck, testes, build e o SDK compilado no Node 18); e Docker (sobe o compose com PostgreSQL e confere health, login, criações simultâneas, regras e auditoria).

## Decisões e trade-offs

1. **Avaliação local no SDK.** Nenhuma ida à rede por checagem, e o contexto do usuário não sai do app. Custo: as regras ficam visíveis no navegador, então flag não guarda segredo.
2. **SSE em vez de WebSocket.** O fluxo é só servidor para cliente, sobre HTTP comum, atravessa proxies e reconecta fácil. O polling com ETag cobre a queda do stream.
3. **Versão por ambiente com UPDATE atômico na mesma transação, e ETag = versão.** Duas mudanças seguidas nunca têm a mesma versão. Se tivessem, o 304 esconderia a segunda.
4. **Aviso só depois do commit** (`@TransactionalEventListener(AFTER_COMMIT)`) **e leitura da versão antes das flags.** O cliente nunca guarda conteúdo velho com versão nova. O stream é registrado antes de ler a versão, para não perder aviso.
5. **MurmurHash3 x86_32 sobre UTF-8.** É estável, rápido e fácil de portar. Os vetores publicados no `cases.json` amarram as duas implementações.
6. **Duas cadeias do Spring Security** (JWT stateless no admin, chave de SDK no cliente). A chave é conferida no banco a cada requisição, então girar vale na hora e fecha os streams abertos. Custo: uma consulta por requisição. Cache é um próximo passo.
7. **JWT em cookie httpOnly atrás de um proxy do Next.** O token nunca chega ao JavaScript do navegador. O proxy só repassa `admin/*` e `auth/me`, e `SameSite=Lax` protege as mutações contra CSRF.
8. **H2 no dev e nos testes, PostgreSQL no prod, com o mesmo Flyway.** Sem Testcontainers, porque a máquina de desenvolvimento não tem Docker. O CI repete os testes do servidor no PostgreSQL e sobe o compose para validar a imagem.
9. **Streams em memória.** É simples e certo para uma instância. Cada aviso sai depois do commit, em uma thread virtual por cliente: quem salva não espera ninguém, e um cliente travado não segura os outros. Com várias réplicas, cada uma só avisa os próprios clientes. O próximo passo seria LISTEN/NOTIFY do PostgreSQL ou Redis pub/sub.
10. **Auditoria na mesma transação** (`Propagation.MANDATORY`). Nenhuma mudança fica sem registro, e salvar sem mudar nada não gera versão nem auditoria. Cada evento guarda a chave do projeto, sem chave estrangeira, então o histórico sobrevive à exclusão. Custo: um projeto recriado com a mesma chave mostra também o histórico do antigo.
11. **Uma mudança por vez em cada projeto.** Toda mudança começa travando a linha do projeto (`SELECT ... FOR UPDATE`). Dois admins na mesma flag não se sobrescrevem, uma flag criada junto com um ambiente existe nele, e a mesma chave criada duas vezes dá 409. Custo: mudanças simultâneas no mesmo projeto esperam a vez. As leituras não travam.
12. **Sem profile padrão.** Só o `./mvnw spring-boot:run` ativa o profile dev. O jar sem profile recusa subir, em vez de rodar com o segredo e a senha de desenvolvimento.
13. **Limite de senhas erradas por usuário e por endereço.** Em 15 minutos, cada endereço erra até 5 vezes a senha de um usuário, e todos os endereços somados erram até 50. Depois a API responde 429 com o tempo de espera, igual para usuário que não existe. Cada senha em conferência ocupa uma vaga, então pedidos simultâneos não passam do limite. O navegador que já entrou na conta fica fora da soma: quem ataca de muitos endereços não tranca o dono. No login pelo painel, o servidor só acredita no endereço do visitante com um segredo em comum, porque qualquer um escreve um `X-Forwarded-For`. Custo: a contagem fica em memória, como os streams, e recomeça quando o servidor reinicia.

## Deploy

Nada foi publicado, e estes passos não foram testados em nenhum provedor. Ficam como roteiro para o dono do repositório.

**Servidor.** Use a imagem do `server/Dockerfile` em qualquer host de containers (Render, Fly.io, Railway), mais um PostgreSQL gerenciado. O profile prod já vem na imagem; fora do Docker, rode o jar com `SPRING_PROFILES_ACTIVE=prod`.

- `DATABASE_URL`: `jdbc:postgresql://host:5432/banco`
- `DATABASE_USERNAME` e `DATABASE_PASSWORD`
- `INTERRUPTOR_JWT_SECRET`: 32+ bytes aleatórios
- `INTERRUPTOR_ADMIN_USERNAME`: opcional, padrão `admin`
- `INTERRUPTOR_ADMIN_PASSWORD`
- `INTERRUPTOR_PROXY_SECRET`: opcional, o mesmo valor do painel (abaixo)
- `SERVER_FORWARD_HEADERS_STRATEGY=native`: opcional, só atrás de um proxy. O limite de login passa a ver o endereço de quem chama a API, e não o do proxy
- `PORT`: opcional

O Flyway cria as tabelas na primeira subida, e o admin nasce das variáveis.

**Painel.** Em qualquer host Node. O painel depende do SDK do próprio monorepo, então instale na raiz, gere o SDK e só depois o painel:

```bash
npm install
npm run build:sdk
npm run build -w dashboard
npm run start -w dashboard
```

- `INTERRUPTOR_API_URL`: URL do servidor, usada pelo proxy no lado do servidor do Next.
- `NEXT_PUBLIC_INTERRUPTOR_API_URL`: URL pública do servidor, usada pelo Playground no navegador.
- `INTERRUPTOR_PROXY_SECRET`: opcional, 32+ caracteres aleatórios, o mesmo valor no servidor. Defina só se um proxy na frente do painel escrever o endereço do visitante no fim de `X-Forwarded-For`. Sem ele, o limite de senhas erradas conta os visitantes do painel como um só endereço.

Sirva o painel por HTTPS: em produção o cookie da sessão é `Secure`, e em HTTP o navegador não o guarda. Só o localhost é exceção, e no Safari nem ele.

**SDK.** Quando quiser publicar: `npm run build:sdk` e depois `npm publish -w interruptor-sdk`.

## Próximos passos

- Cache de chaves e do ruleset, com invalidação por evento.
- Aviso entre réplicas.
- Auditoria global no painel (a API já existe).
- Métricas de avaliação por flag.
- SDK Java, já que o motor existe no servidor.
- Tela de usuários no painel (a API já existe).
- Testes E2E com Playwright.
- Flags multivariadas (hoje fora do escopo).

## Estrutura

```text
interruptor/
├── server/               API Java 21 + Spring Boot (admin, cliente, SSE, Flyway)
├── sdk-js/               SDK TypeScript (interruptor-sdk), com hook React
├── dashboard/            Painel Next.js + Tailwind e Playground
├── conformance/          cases.json: casos compartilhados entre Java e TypeScript
├── docs/                 Prints, demo animada e plano de implementação
├── .github/workflows/    CI (servidor, Node, Docker)
└── docker-compose.yml    PostgreSQL 17 + servidor (profile prod)
```

## Licença

MIT. Veja [LICENSE](LICENSE).
