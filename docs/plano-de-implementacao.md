# Interruptor — plano de implementação

> **Para agentes:** use superpowers:executing-plans para executar este plano tarefa a tarefa. Os passos usam caixas (`- [ ]`) para acompanhamento.

**Objetivo:** um serviço de feature flags completo — servidor Java, SDK TypeScript com hook React e painel Next.js — em que ligar uma flag no painel muda a interface do Playground ao vivo.

**Arquitetura:** monorepo com `server/` (Spring Boot: API admin com JWT, API de cliente com chave de SDK, SSE), `sdk-js/` (avaliação local, SSE sobre `fetch`, polling com ETag de reserva), `dashboard/` (Next.js; o navegador fala com o Java através de um proxy do próprio Next, que guarda o JWT num cookie httpOnly) e `conformance/cases.json`, que as duas linguagens executam.

**Stack:** Java 21, Spring Boot 4.2.1 (Web MVC, Security, OAuth2 Resource Server para JWT, Data JPA, Flyway, Validation, Actuator), H2/PostgreSQL; TypeScript, tsup, Vitest, Testing Library; Next.js 16, React 19, Tailwind CSS 4, SWR.

**Spec:** `../_planejamento/2026-12-19-portfolio-design.md` (fora do repo), seções "Padrões comuns aos quatro projetos" e "Projeto 2 — Interruptor".

## Restrições globais

- Identificadores em inglês; interface em pt-BR; `README.md` em PT-BR com link para `README.en.md`. Licença MIT.
- Conventional Commits, um commit por funcionalidade com testes passando, terminando em `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Push no fim de cada tarefa (quando houver login no `gh`).
- TDD. Java: JUnit Jupiter, AssertJ, Spring Boot Test, MockMvc. TS: Vitest e Testing Library. Nada exige Docker.
- Sem Maven global: sempre `./mvnw`. H2 no dev e nos testes, PostgreSQL no profile `prod`, Flyway.
- Dados de exemplo fictícios. Preços da loja do Playground em centavos inteiros.
- Fora do escopo: flags multivariadas, experimentos/analytics, multi-tenant, SDKs em outras linguagens, publicar no npm, deploy.

## Avaliação de uma flag (fonte da verdade: `conformance/cases.json`)

```
evaluate(flag, context, fallback = false)
 1. flag ausente                          → fallback      FLAG_NOT_FOUND
 2. flag.enabled = false                  → false         DISABLED
 3. alguma regra não bate (regras com E)  → defaultValue  TARGETING_MISS
 4. usuário dentro do rollout             → true          IN_ROLLOUT
 5. senão                                 → false         OUT_OF_ROLLOUT

dentro do rollout: pct >= 100 → sim; pct <= 0 → não; userKey ausente/vazio → não;
  senão murmur3_x86_32(UTF-8(flagKey + ":" + userKey), seed 0) como inteiro sem sinal, % 100 < pct
```

Regra `{attribute, operator, values: string[]}`; `v = context[attribute]`, ausente ou `null` → não bate.

| operador | bate quando |
|---|---|
| `equals` | `same(v, values[0])` |
| `in` | algum `x` de `values` com `same(v, x)` |
| `contains` | `v` é texto e contém algum `x` de `values` (diferencia maiúsculas) |
| `greaterThan` / `lessThan` | `num(v) > / < num(values[0])`; se algum lado não for numérico, não bate |
| desconhecido | nunca bate (servidor mais novo que o SDK não derruba ninguém) |

`same`: texto compara exato; número compara numericamente com `x` lido como número; booleano compara com `"true"`/`"false"`. `num`: número finito, ou texto no formato `^-?\d+(\.\d+)?$`.

Contexto: objeto plano, `{ userKey: "usuario-42", country: "BR", plan: "pro", age: 30 }`. `userKey` também pode ser alvo de regra (segmentação individual).

## Contratos HTTP

Admin (JWT `Authorization: Bearer`; GET exige ADMIN ou VIEWER, o resto ADMIN; `/api/admin/users` só ADMIN):

| Método e caminho | Corpo → resposta |
|---|---|
| `POST /api/auth/login` (público) | `{username, password}` → `{token, expiresAt, user: {username, role}}`; 401 |
| `GET /api/auth/me` | `{username, role}` |
| `GET/POST /api/admin/users` | `{username, password, role}` → `{username, role, createdAt}` |
| `GET/POST /api/admin/projects` | `{key, name}` → `Project {key, name, environments: [{key, name}]}`; cria development, staging e production |
| `GET/PUT/DELETE /api/admin/projects/{p}` | `{name}` |
| `GET/POST /api/admin/projects/{p}/environments` | `{key, name}` → `Environment {key, name, sdkKey, version}` |
| `DELETE /api/admin/projects/{p}/environments/{e}` | 204 |
| `POST /api/admin/projects/{p}/environments/{e}/sdk-key` | gira a chave → `Environment` |
| `GET/POST /api/admin/projects/{p}/flags` | `{key, name, description}` → `Flag {key, name, description, createdAt, environments: {envKey: FlagConfig}}` |
| `GET/PUT/DELETE /api/admin/projects/{p}/flags/{f}` | `{name, description}` |
| `PATCH /api/admin/projects/{p}/flags/{f}/environments/{e}` | parcial `{enabled?, defaultValue?, rolloutPercentage?, rules?}` → `Flag` |
| `GET /api/admin/projects/{p}/audit?flagKey=&page=&size=` | `{items: [{id, createdAt, actor, action, environment, flagKey, before, after}], page, size, totalItems}` |

`FlagConfig = {enabled, defaultValue, rolloutPercentage, rules, updatedAt}`. Flag nova: desligada, `defaultValue=false`, rollout 100, sem regras. Erros em `application/problem+json`. Chaves: `^[a-z0-9]+(-[a-z0-9]+)*$`, até 64 caracteres. Validação de regras: até 20 regras; `values` não vazio; `equals`, `greaterThan` e `lessThan` com exatamente um valor; `greaterThan`/`lessThan` numérico; rollout inteiro de 0 a 100.

Cliente (cabeçalho `X-SDK-Key`; CORS liberado para qualquer origem, expõe `ETag`):

| Método e caminho | Resposta |
|---|---|
| `GET /api/client/ruleset` | `{project, environment, version, flags: {key: {key, enabled, defaultValue, rolloutPercentage, rules}}}` com `ETag: "<version>"`; `If-None-Match` igual → 304 |
| `POST /api/client/evaluate` | `{context, flagKeys?}` → `{environment, version, results: {key: {value, reason}}}` |
| `GET /api/client/stream` | `text/event-stream`: `event: version` + `data: {"version": N}` ao conectar e a cada mudança; comentário `: ping` a cada 20 s |

Auditoria: ações `PROJECT_CREATED`, `PROJECT_UPDATED`, `ENVIRONMENT_CREATED`, `ENVIRONMENT_DELETED`, `SDK_KEY_ROTATED`, `FLAG_CREATED`, `FLAG_UPDATED`, `FLAG_DELETED`, `FLAG_CONFIG_UPDATED`, com `before`/`after` em JSON.

Versão do ambiente: qualquer mudança que altere o ruleset faz `UPDATE environment SET version = version + 1` atômico na mesma transação; depois do commit, o servidor avisa os streams SSE daquele ambiente.

## Foco de revisão

1. Conexão SSE cai (servidor reinicia, proxy corta): o SDK passa a fazer polling com ETag e reconecta com backoff, sem ficar com flags velhas. Teste na Tarefa 3.
2. Duas mudanças no mesmo ambiente: cada uma gera uma versão diferente; se não, o ETag devolve 304 e esconde a segunda. Teste na Tarefa 7.
3. Interruptor falha no painel (VIEWER recebe 403, rede cai): a atualização otimista volta atrás e avisa. Teste na Tarefa 11.
4. Regra inválida (sem valores, `greaterThan` com texto, rollout 150): 400 com mensagem clara, nada é gravado. Teste na Tarefa 7.
5. Chave de SDK girada: a antiga passa a receber 401 na hora. Teste na Tarefa 8.

---

### Tarefa 1: base do repo e casos de conformidade

**Arquivos:** `.gitignore`, `.gitattributes` (`* text=auto eol=lf`, `*.cmd eol=crlf`), `.editorconfig`, `LICENSE`, `conformance/cases.json`, `conformance/README.md`.

**Produz:** `cases.json` com `{version: 1, hash: {algorithm, seed, vectors: [{input, seed, expected, hex}], buckets: [{flagKey, userKey, expected}]}, cases: [{name, flag|null, context, fallback?, expected: {value, reason}}]}`.

- [ ] Vetores de MurmurHash3 x86_32 publicados: `("",0)=0`, `("",1)=0x514e28b7`, `("",0xffffffff)=0x81f16f39`, `("\0\0\0\0",0)=0x2362f9de`, `("a",0x9747b28c)=0x7fa09ea6`, `("ab",…)=0x74875592`, `("abc",…)=0xc84a62dd`, `("aaaa",…)=0x5a97808a`, `("Hello, world!",…)=0x24884cba`, `("ππππππππ",…)=0xd58063c1`, `("The quick brown fox jumps over the lazy dog",…)=0x2fa826cd`.
- [ ] Casos (cerca de 40) cobrindo cada linha da tabela de avaliação e de operadores, incluindo: flag ausente com fallback `true`; desligada vence `defaultValue=true`; regra falha devolve `defaultValue=true`; regras batem mas usuário fora do rollout → `false`; fronteira `bucket == pct` (fora) e `bucket == pct-1` (dentro); `userKey` ausente e vazio; número vs `"30.0"`; booleano; `contains` em número não bate; texto numérico em `greaterThan`; operador desconhecido; `null` no contexto; `userKey` como alvo. Os `buckets` e os casos de rollout são calculados pela implementação TS depois que ela passa nos vetores publicados e ficam congelados no arquivo.
- [ ] Commit: `test(conformance): casos de avaliação compartilhados entre linguagens` (junto com a Tarefa 2).

### Tarefa 2: SDK — hash e avaliação

**Arquivos:** `sdk-js/package.json` (`interruptor-sdk`, ESM+CJS, `exports` `.` e `./react`, `react` como peer opcional), `tsconfig.json`, `tsup.config.ts`, `vitest.config.ts`, `eslint.config.js`, `src/types.ts`, `src/murmur3.ts`, `src/evaluate.ts`, `src/index.ts`; testes `test/murmur3.test.ts`, `test/conformance.test.ts`.

**Produz:** `murmur3_32(input: string, seed = 0): number` (sem sinal), `bucketOf(flagKey: string, userKey: string): number`, `evaluate(flag: FlagConfig | undefined, context: EvaluationContext, fallback = false): EvaluationResult`, tipos `FlagRule`, `FlagConfig`, `Ruleset`, `EvaluationContext`, `EvaluationReason`, `EvaluationResult`.

- [ ] Teste: cada `hash.vectors` → `murmur3_32(input, seed) === expected`; cada `hash.buckets` → `bucketOf` igual; cada `cases` → `evaluate(flag ?? undefined, context, fallback ?? false)` igual a `expected`; 10.000 usuários com rollout 30 → entre 28% e 32% dentro.
- [ ] Rodar `npm test -w interruptor-sdk` → falha (módulos inexistentes).
- [ ] Implementar com `TextEncoder`, `Math.imul` e `>>> 0`.
- [ ] Rodar de novo → passa. Commit `feat(sdk): avaliação local com hash MurmurHash3 e regras de público`.

### Tarefa 3: SDK — cliente com SSE, polling e ETag

**Arquivos:** `src/sse.ts`, `src/client.ts`; testes `test/sse.test.ts`, `test/client.test.ts` (fetch falso injetado e timers falsos do Vitest).

**Consome:** `evaluate`, `Ruleset`. **Produz:** `createClient({sdkKey, baseUrl, streaming = true, pollIntervalMs = 30000, fetch?}): InterruptorClient` com `ready(): Promise<void>`, `isEnabled(key, context = {}, fallback = false): boolean`, `evaluate(key, context?, fallback?): EvaluationResult` (motivo `CLIENT_NOT_READY` antes da primeira carga), `on('change', (changedKeys: string[]) => void)` e `on('error', (e: Error) => void)` devolvendo a função de cancelar, `getRuleset()`, `close()`. `createSseParser(onEvent: (e: {event, data}) => void): {push(chunk: string)}`.

- [ ] Testes: parser junta eventos quebrados entre pedaços, ignora comentários, aceita `\r\n`; `ready()` resolve após o primeiro `GET /ruleset` e manda `X-SDK-Key`; antes disso `isEnabled` devolve o fallback; 401 rejeita `ready()` com `InterruptorError` (status 401); evento `version` maior que o atual dispara GET com `If-None-Match` e emite `change` só com as chaves alteradas; 304 não emite nada; stream que falha liga o polling no intervalo configurado e reconecta com backoff (1 s, 2 s, 4 s… até 30 s), e a reconexão desliga o polling; `close()` aborta tudo.
- [ ] Rodar → falha. Implementar (SSE lido de `response.body` com `TextDecoder`, sem dependências). Rodar → passa. Commit `feat(sdk): cliente com atualização por SSE e polling com ETag de reserva`.

### Tarefa 4: SDK — hook React e build

**Arquivos:** `src/react.tsx`, `test/react.test.tsx`, `README.md` do pacote.

**Produz:** `InterruptorProvider({client, children})`, `useInterruptorClient()`, `useFlag(flagKey, context?, fallback = false): boolean` com `useSyncExternalStore` (snapshot do servidor = fallback).

- [ ] Teste: componente com `useFlag('novo-checkout', {userKey: 'u1'})` mostra o fallback, depois `true` quando o cliente falso emite `change`; `useFlag` fora do provider lança erro claro.
- [ ] Rodar → falha; implementar; rodar → passa; `npm run build -w interruptor-sdk` gera `dist/index.{js,cjs,d.ts}` e `dist/react.*`. Commit `feat(sdk): hook useFlag para React`.

### Tarefa 5: servidor — base e avaliação em Java

**Arquivos:** `server/` gerado no start.spring.io (Boot 4.2.1, Java 21, Maven, `dev.interruptor`; web, security, oauth2-resource-server, data-jpa, flyway, h2, postgresql, validation, actuator); `evaluation/{Evaluator,Murmur3,FlagDefinition,Rule,EvaluationResult,Reason,Operator}.java`; testes `Murmur3Test`, `ConformanceTest` lendo `../conformance/cases.json`.

**Produz:** `Murmur3.hash32(String, int seed): long` (sem sinal), `Murmur3.bucket(String flagKey, String userKey): int`, `Evaluator.evaluate(FlagDefinition, Map<String,Object>, boolean fallback): EvaluationResult`, `record Rule(String attribute, String operator, List<String> values)`, `enum Operator {EQUALS("equals"), IN("in"), CONTAINS("contains"), GREATER_THAN("greaterThan"), LESS_THAN("lessThan")}` com `Optional<Operator> fromJson(String)`.

- [ ] Testes dinâmicos (`@TestFactory`), um por caso e por vetor, com o nome do caso.
- [ ] `./mvnw test` → falha; implementar (pacote sem Spring); `./mvnw test` → passa. Commit `feat(server): avaliação em Java validada pelos casos de conformidade`.

### Tarefa 6: servidor — usuários e autenticação

**Arquivos:** `db/migration/V1__schema.sql` (tabelas `app_user`, `project`, `environment`, `flag`, `flag_config`, `audit_event`; JSON em `VARCHAR(65535)`), `users/{AppUser,Role,AppUserRepository,UserService,UserController,AdminBootstrap}.java`, `security/{SecurityConfig,JwtConfig,TokenService,AuthController}.java`, `common/{ApiExceptionHandler,NotFoundException,ConflictException}.java`, `application.yml`, `application-dev.yml`, `application-prod.yml`, `src/test/resources/application-test.yml`; teste `AuthApiTest`.

**Produz:** JWT HS256 (segredo `interruptor.security.jwt-secret`, 8 h, claim `roles`), duas `SecurityFilterChain` (cliente em `/api/client/**`, admin no resto), admin inicial de `INTERRUPTOR_ADMIN_USERNAME`/`INTERRUPTOR_ADMIN_PASSWORD` (padrões só no profile dev), `AuditService.currentActor()` lê o usuário do contexto.

- [ ] Testes: login certo devolve token que abre `/api/auth/me`; senha errada → 401 problem+json; sem token → 401; VIEWER faz GET mas recebe 403 em POST; VIEWER não lista usuários; ADMIN cria VIEWER; `/actuator/health` é público.
- [ ] Rodar → falha; implementar; rodar → passa. Commit `feat(server): login com JWT e papéis ADMIN e VIEWER`.

### Tarefa 7: servidor — projetos, ambientes, flags e auditoria

**Arquivos:** `projects/{Project,Environment,ProjectRepository,EnvironmentRepository,ProjectService,ProjectController,EnvironmentController,SdkKeys}.java`, `flags/{Flag,FlagConfig,FlagRepository,FlagConfigRepository,FlagService,FlagController,RuleListConverter,RuleValidator}.java` e DTOs, `audit/{AuditEvent,AuditAction,AuditEventRepository,AuditService,AuditController}.java`, `client/RulesetChangedEvent.java`; testes `ProjectApiTest`, `FlagApiTest`, `AuditApiTest`.

**Produz:** `EnvironmentRepository.bumpVersion(long environmentId)` (update atômico), `RulesetChangedEvent(long environmentId, long version)` publicado após cada mudança, chave de SDK `int-<ambiente>-<32 caracteres base64url aleatórios>`.

- [ ] Testes: criar projeto cria os 3 ambientes com chaves distintas; chave repetida → 409; criar flag cria config desligada em todos os ambientes; PATCH `{enabled: true}` muda só aquele ambiente; duas mudanças seguidas → versões estritamente crescentes; regra sem valores, `greaterThan` com `"abc"` e rollout 150 → 400 sem gravar; auditoria registra ator, ação, antes e depois, mais recente primeiro, filtrável por flag; apagar flag some do ruleset.
- [ ] Rodar → falha; implementar; rodar → passa. Commit `feat(server): API admin de projetos, ambientes e flags com auditoria`.

### Tarefa 8: servidor — API de cliente e SSE

**Arquivos:** `client/{SdkKeyAuthenticationFilter,SdkPrincipal,RulesetService,ClientController,StreamRegistry}.java`; teste `ClientApiTest`.

**Consome:** `RulesetChangedEvent`, `Evaluator`. **Produz:** endpoints de cliente da tabela acima; `StreamRegistry` com `@TransactionalEventListener(AFTER_COMMIT)` e heartbeat `@Scheduled`.

- [ ] Testes: sem chave ou chave inválida → 401; ruleset traz só o ambiente da chave, com `ETag`; `If-None-Match` igual → 304; evaluate devolve valor e motivo (flag inexistente → `FLAG_NOT_FOUND`); depois de girar a chave, a antiga → 401; stream abre, manda `version` e, após um PATCH, manda a nova versão; preflight CORS aceita `X-SDK-Key` e expõe `ETag`.
- [ ] Rodar → falha; implementar; rodar → passa. Commit `feat(server): API de cliente com ETag e stream SSE de mudanças`.

### Tarefa 9: servidor — dados de exemplo e profile prod

**Arquivos:** `demo/DemoDataSeeder.java` (profile dev, só com banco vazio), `application-prod.yml`, `server/Dockerfile`, `docker-compose.yml` (opcional); teste `DemoDataSeederTest`.

**Produz:** projeto `loja-exemplo` com flags `banner-promocao`, `novo-checkout` (production: `country in [BR, PT]`, rollout 50), `frete-gratis`, `avaliacoes` (`plan equals pro`), `tema-escuro`; usuário `leitor`/`leitor123` (VIEWER); histórico de auditoria feito pelos próprios serviços.

- [ ] Teste: seeder em banco vazio cria o projeto e as 5 flags; rodar de novo não duplica.
- [ ] Rodar → falha; implementar; rodar → passa; subir com `./mvnw spring-boot:run` e conferir o ruleset com `curl`. Commit `feat(server): dados de exemplo e profile de produção com PostgreSQL`.

### Tarefa 10: painel — base, login e proxy

**Arquivos:** `package.json` na raiz (workspaces `sdk-js` e `dashboard`), `dashboard/` do `create-next-app` (TS, Tailwind, ESLint, `src/`), `src/app/api/session/route.ts`, `src/app/api/backend/[...path]/route.ts`, `src/proxy.ts`, `src/app/login/page.tsx`, `src/app/(app)/layout.tsx`, `src/lib/{api,types}.ts`, `src/components/ui/*`; teste `src/lib/api.test.ts`.

**Produz:** cookie httpOnly `interruptor_token`; `apiFetch<T>(path, init?)` contra `/api/backend/*` lançando `ApiError {status, detail}`; o proxy só repassa `admin/*` e `auth/me`; hooks SWR `useMe`, `useProjects`, `useFlags(project)`, `useEnvironments(project)`, `useAudit(project, flagKey?)`.

- [ ] Teste: `apiFetch` lança `ApiError` com o `detail` do problem+json; 401 redireciona para `/login`.
- [ ] Implementar; `npm test -w dashboard` e `npm run build -w dashboard` passam; login funciona contra o servidor local. Commit `feat(dashboard): login e proxy autenticado para a API`.

### Tarefa 11: painel — flags, interruptores e editor de regras

**Arquivos:** `src/app/(app)/p/[project]/flags/page.tsx`, `src/app/(app)/p/[project]/flags/[flag]/page.tsx`, `src/components/flags/{FlagToggle,RulesEditor,RolloutSlider,NewFlagDialog}.tsx`; testes `FlagToggle.test.tsx`, `RulesEditor.test.tsx`.

- [ ] Testes: `FlagToggle` muda na hora, chama `PATCH` e, se a API falhar (403), volta ao estado anterior e mostra a mensagem; VIEWER vê o interruptor desabilitado; `RulesEditor` adiciona regra, troca operador, separa valores por vírgula, remove regra e mostra erro para `greaterThan` não numérico.
- [ ] Implementar com SWR (`optimisticData` + `rollbackOnError`); testes passam. Commit `feat(dashboard): lista de flags com interruptores otimistas e editor de regras`.

### Tarefa 12: painel — auditoria e chaves de SDK

**Arquivos:** `src/app/(app)/p/[project]/audit/page.tsx`, `src/app/(app)/p/[project]/sdk-keys/page.tsx`, `src/lib/{audit,snippet}.ts`; testes `audit.test.ts`, `snippet.test.ts`.

**Produz:** `describeAuditEvent(e): {title: string, changes: {field, before, after}[]}`, `buildSnippet(kind: 'node' | 'react', {sdkKey, baseUrl, flagKey}): string`.

- [ ] Testes: `FLAG_CONFIG_UPDATED` só com `enabled` vira "ligou/desligou a flag X em production"; mudanças de rollout e regras aparecem como antes → depois; snippet traz chave e URL reais.
- [ ] Implementar; testes passam. Commit `feat(dashboard): linha do tempo de auditoria e página de chaves de SDK`.

### Tarefa 13: painel — Playground

**Arquivos:** `src/app/(app)/p/[project]/playground/page.tsx`, `src/components/playground/{StorePreview,ContextPanel,EventLog}.tsx`.

**Consome:** `createClient`, `InterruptorProvider`, `useFlag`, `bucketOf` do SDK; `NEXT_PUBLIC_INTERRUPTOR_API_URL` (padrão `http://localhost:8080`).

- [ ] Loja fictícia que reage às 5 flags; painel de contexto (`userKey` com botão "sortear", país, plano); interruptores das flags ao lado; registro de eventos `change` recebidos por SSE; motivo e bucket de cada flag.
- [ ] Verificação no navegador embutido: alternar `banner-promocao` muda a loja sem recarregar. Commit `feat(dashboard): Playground que reage às flags ao vivo`.

### Tarefa 14: CI, README e publicação

**Arquivos:** `.github/workflows/ci.yml` (job `server`: `./mvnw -B verify`; job `web`: `npm ci`, lint, typecheck, testes, build), `README.md`, `README.en.md`, `docs/prints/*.png`.

- [ ] README: problema, prints (lista de flags, editor, auditoria, Playground), como rodar em 3 comandos, diagrama Mermaid, algoritmo de avaliação, conformidade, decisões e trade-offs, próximos passos, passo a passo de deploy.
- [ ] `gh repo create interruptor --public --source . --remote origin`, topics, push, CI verde. Commits `ci: build, lint e testes no GitHub Actions` e `docs: README com prints e decisões`.
