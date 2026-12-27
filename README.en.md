# Interruptor

Feature flags with a Java server, a TypeScript SDK and a Next.js dashboard. Turn features on and off, or roll them out gradually, without a new deploy.

[![CI](https://github.com/Ryzn404/interruptor/actions/workflows/ci.yml/badge.svg)](https://github.com/Ryzn404/interruptor/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Versão em português](README.md)

<img src="docs/prints/playground-ao-vivo.svg" width="100%" alt="Three-frame demo: the sample store; the Frete grátis flag turned on in the dashboard; the store receiving the change over SSE without a reload">

## The problem

Teams need three things that a deploy does not handle well:

- turn a feature on or off without shipping a new version;
- release it to a percentage of users, or only to an audience (country, plan);
- know who changed what, and when.

Interruptor does this with a server that stores the rules, an SDK that evaluates flags inside the app, and a dashboard to operate it all.

## What is in here

- **Java 21 + Spring Boot 4.2 server.** Admin API with JWT, ADMIN and VIEWER roles and a limit on wrong passwords, an audit log of every change, and a client API with SDK key, ETag and SSE.
- **TypeScript SDK `interruptor-sdk`.** Evaluates locally and receives changes over SSE, with polling + ETag as a fallback. Works in Node and in the browser, ships a `useFlag` React hook, and builds to ESM + CJS (tsup). Ready for npm, not published.
- **Next.js 16 + Tailwind dashboard.** Per-environment flags with optimistic toggles, a rules and rollout editor, an audit timeline, SDK keys with a code snippet, and a Playground.
- **`conformance/cases.json`.** The Java and TypeScript suites run exactly the same cases. If the two languages disagree, CI fails.

## Screenshots

The UI is in Portuguese, so the screenshots show Portuguese labels.

| | |
|---|---|
| ![Flags](docs/prints/flags.jpg)<br>Per-environment flags, with toggles. | ![Rules](docs/prints/regras.jpg)<br>Rules and rollout editor. |
| ![Audit](docs/prints/auditoria.jpg)<br>Audit timeline. | ![SDK keys](docs/prints/chaves-sdk.jpg)<br>SDK keys with a code snippet. |
| ![Playground before](docs/prints/playground-antes.jpg)<br>Playground: the store before the change. | ![Playground after](docs/prints/playground-depois.jpg)<br>Playground: the store already changed, no reload. |

## Running it

Requirements: JDK 21 and Node 24+ (developed with Node 26).

```bash
cd server && ./mvnw spring-boot:run   # terminal 1: API at http://localhost:8080, with sample data
npm install                           # terminal 2, at the repo root
npm run dev                           # dashboard at http://localhost:3000
```

- Logins, dev profile only: `admin` / `admin123` (ADMIN) and `leitor` / `leitor123` (VIEWER).
- The same commands work in PowerShell 7 (`./mvnw` runs `mvnw.cmd`). Windows PowerShell 5.1 has no `&&`, so use `cd server; ./mvnw spring-boot:run`.
- Dev uses a file-based H2 database (`server/data/`). Deleting that folder recreates the sample data.
- To see it work: open the Playground in one tab and Flags in another, change something, and watch the store update.
- On a phone on the same network: open the `Network` address that `npm run dev` prints.

Optional, with Docker: set `INTERRUPTOR_JWT_SECRET` (32+ characters) and `INTERRUPTOR_ADMIN_PASSWORD`, then run `docker compose up --build`. This starts PostgreSQL 17 and the server in the prod profile.

## Architecture

```mermaid
flowchart LR
    B["Browser (dashboard)"] -->|"/api/session, /api/backend/*<br>httpOnly cookie"| N["Next route handlers"]
    N -->|"/api/auth/**, /api/admin/**<br>Bearer JWT"| A["Admin API"]
    P["Playground and apps using the SDK"] -->|"X-SDK-Key<br>/ruleset (ETag), /evaluate, /stream (SSE)"| C["Client API"]
    subgraph S["Java server"]
        A --> V["Services<br>version +1 and audit<br>in the same transaction"]
        V -->|"after commit"| R["StreamRegistry"]
        R -->|"event: version"| C
    end
    V --> D[("H2 or PostgreSQL<br>Flyway")]
    C --> D
```

Every change bumps the environment version with an atomic UPDATE and writes the audit entry in the same transaction. Only after the commit is an event published, and `StreamRegistry` notifies the clients of that environment over SSE.

## How evaluation works

| Order | Situation | Result | Reason |
|---|---|---|---|
| 1 | Flag does not exist | fallback | `FLAG_NOT_FOUND` |
| 2 | Flag is off | `false` | `DISABLED` |
| 3 | Some rule fails (rules combine with AND) | default value | `TARGETING_MISS` |
| 4 | Inside the rollout | `true` | `IN_ROLLOUT` |
| 5 | Otherwise | `false` | `OUT_OF_ROLLOUT` |

**Rollout:** `murmur3_x86_32(UTF-8 of "flagKey:userKey", seed 0) % 100 < percentage`. 100% includes everyone and 0% includes no one. Without a `userKey`, the user is left out. The same user always lands in the same bucket.

**Operators:** `equals`, `in`, `contains` (text only), `greaterThan` and `lessThan` (numeric; text that is not a number never matches). A missing attribute or an unknown operator never matches.

## Cross-language conformance

The server and the SDK implement the same engine, each in its own language. To make sure they do not drift, `conformance/cases.json` holds:

- 11 published MurmurHash3 vectors (including multibyte UTF-8);
- 11 buckets (flag + user pairs), one of them with an emoji cut in half, which Java and JavaScript encode differently by default;
- 48 evaluation cases.

`ConformanceTest` (JUnit, `@TestFactory`) and `conformance.test.ts` (Vitest) read the same file, and CI runs both. Changing a rule? Change the file, and both implementations must agree.

## API

**Client**, with the `X-SDK-Key` header:

- `GET /api/client/ruleset`: the ETag is the environment version. A matching `If-None-Match` returns 304.
- `POST /api/client/evaluate` with `{context, flagKeys?}` returns `{environment, version, results}`.
- `GET /api/client/stream`: SSE with `event: version` on connect and on every change, plus a comment every 20 s.
- CORS is open, without credentials, and exposes `ETag`.

**Admin**, with JWT:

- Login: `POST /api/auth/login` and `GET /api/auth/me`. Too many wrong passwords return 429 with `Retry-After`.
- Projects: `/api/admin/projects`.
- Environments: `/api/admin/projects/{project}/environments`, plus `POST .../environments/{env}/sdk-key` to rotate the key.
- Flags: `/api/admin/projects/{project}/flags`, plus `PATCH .../flags/{flag}/environments/{env}`.
- Audit: `/api/admin/projects/{project}/audit?flagKey=&before=&size=`, where `before` is the `id` of the last event seen. `/audit/flags` lists the flags that have a history, including deleted ones. `/api/admin/audit`, ADMIN only, shows everything, including deleted projects and created users.
- Users: `/api/admin/users`, ADMIN only.
- GET requires ADMIN or VIEWER, and changes require ADMIN. Errors are returned as `application/problem+json`, with messages in Portuguese, and an unknown or wrongly typed field returns 400 naming it.

## Using the SDK

```ts
import { createClient } from 'interruptor-sdk';

const client = createClient({ sdkKey: 'your-key', baseUrl: 'http://localhost:8080' });
await client.ready();

if (client.isEnabled('novo-checkout', { userKey: 'usuario-42', country: 'BR' })) {
  // new path
}

client.on('change', (keys) => console.log('changed:', keys));
```

In React:

```tsx
import { InterruptorProvider, useFlag } from 'interruptor-sdk/react';

function Shipping() {
  const freeShipping = useFlag('frete-gratis', { userKey: 'usuario-42' });
  return freeShipping ? <p>Free shipping</p> : null;
}

// <InterruptorProvider client={client}><Shipping /></InterruptorProvider>
```

What happens underneath, in `sdk-js/src/client.ts`:

- The SDK fetches the ruleset and evaluates flags locally, with no network call per check.
- The SSE stream uses `fetch`, not `EventSource`, so it can send the `X-SDK-Key` header.
- If the stream drops, polling every 30 s with ETag takes over, and the SDK reconnects with a 1 s to 30 s backoff, with jitter so clients do not all return at once. 50 s without a single byte also counts as a drop (the server sends a ping every 20 s).
- In the browser, a hidden tab lets go of the stream and stays on polling; it reconnects at once when it comes back. Among the visible windows of the same site, up to four keep the stream and the others poll. Over HTTP/1.1 a browser opens only 6 connections per host, so without this the sixth window would stop updates for all of them.
- A failed ruleset request is retried with backoff, even while the stream is connected.
- 401 and 403 (invalid or rotated key) reach the `error` listener, reject `ready()` and stop the client.
- `close()` ends the stream and all timers.

## Tests

| Part | Tests | Tools |
|---|---|---|
| Server | 196 | JUnit 5, AssertJ, MockMvc, H2 |
| SDK | 113 | Vitest, fake fetch and fake timers |
| Dashboard | 204 | Vitest + Testing Library |

```bash
cd server && ./mvnw test
npm test
```

CI (GitHub Actions) has 3 jobs: server (the tests on H2 and again on PostgreSQL); Node (lint, typecheck, tests, build and the compiled SDK on Node 18); and Docker (starts the compose stack with PostgreSQL and checks health, login, simultaneous creations, rules and audit).

## Decisions and trade-offs

1. **Local evaluation in the SDK.** No network round trip per check, and the user context never leaves the app. Cost: the rules are visible in the browser, so a flag cannot hold a secret.
2. **SSE instead of WebSocket.** The flow is server to client only, over plain HTTP, it crosses proxies and reconnects easily. Polling with ETag covers a dropped stream.
3. **Per-environment version with an atomic UPDATE in the same transaction, and ETag = version.** Two consecutive changes never share a version. If they did, the 304 would hide the second one.
4. **Notify only after commit** (`@TransactionalEventListener(AFTER_COMMIT)`) **and read the version before the flags.** A client never stores old content with a new version. The stream is registered before the version is read, so no notification is lost.
5. **MurmurHash3 x86_32 over UTF-8.** It is stable, fast and easy to port. The published vectors in `cases.json` tie both implementations together.
6. **Two Spring Security chains** (stateless JWT for admin, SDK key for the client). The key is checked against the database on every request, so rotating it takes effect immediately and closes open streams. Cost: one query per request. Caching is a next step.
7. **JWT in an httpOnly cookie behind a Next proxy.** The token never reaches browser JavaScript. The proxy only forwards `admin/*` and `auth/me`, and `SameSite=Lax` protects mutations against CSRF.
8. **H2 in dev and tests, PostgreSQL in prod, with the same Flyway migrations.** No Testcontainers, because the development machine has no Docker. CI repeats the server tests on PostgreSQL and starts the compose stack to validate the image.
9. **In-memory streams.** Simple and correct for a single instance. Each notification goes out after the commit, on one virtual thread per client: saving waits for no one, and a stuck client does not hold up the others. With several replicas, each one only notifies its own clients. The next step would be PostgreSQL LISTEN/NOTIFY or Redis pub/sub.
10. **Audit in the same transaction** (`Propagation.MANDATORY`). No change goes unrecorded, and saving without changing anything creates neither a version nor an audit entry. Each entry stores the project key, with no foreign key, so the history outlives the project. Cost: a project recreated with the same key also shows the history of the old one.
11. **One change at a time per project.** Every change starts by locking the project row (`SELECT ... FOR UPDATE`). Two admins on the same flag do not overwrite each other, a flag created together with an environment exists in it, and the same key created twice returns 409. Cost: simultaneous changes to the same project wait their turn. Reads take no lock.
12. **No default profile.** Only `./mvnw spring-boot:run` turns on the dev profile. The jar without a profile refuses to start instead of running with the development secret and password.
13. **A limit on wrong passwords per user and per address.** In 15 minutes, each address gets up to 5 wrong passwords for a user, and all addresses together get up to 50. After that the API answers 429 with the time to wait, the same for a user that does not exist. Each password being checked takes up a slot, so simultaneous requests cannot get past the limit. A browser that has already logged in to the account is left out of the total: an attack from many addresses does not lock the owner out. For logins through the dashboard, the server only believes the visitor's address when both share a secret, because anyone can write an `X-Forwarded-For`. Cost: the count lives in memory, like the streams, and starts over when the server restarts.

## Deploy

Nothing has been published, and these steps have not been tested on any provider. They are a guide for the repository owner.

**Server.** Use the image from `server/Dockerfile` on any container host (Render, Fly.io, Railway), plus a managed PostgreSQL. The prod profile is already set in the image; outside Docker, run the jar with `SPRING_PROFILES_ACTIVE=prod`.

- `DATABASE_URL`: `jdbc:postgresql://host:5432/database`
- `DATABASE_USERNAME` and `DATABASE_PASSWORD`
- `INTERRUPTOR_JWT_SECRET`: 32+ random bytes
- `INTERRUPTOR_ADMIN_USERNAME`: optional, defaults to `admin`
- `INTERRUPTOR_ADMIN_PASSWORD`
- `INTERRUPTOR_PROXY_SECRET`: optional, same value as in the dashboard (below)
- `SERVER_FORWARD_HEADERS_STRATEGY=native`: optional, only behind a proxy. The login limit then sees the address of whoever calls the API, not the proxy's
- `PORT`: optional

Flyway creates the tables on first start, and the admin user is created from the variables.

**Dashboard.** On any Node host. The dashboard depends on the SDK in this monorepo, so install at the root, build the SDK, and only then the dashboard:

```bash
npm install
npm run build:sdk
npm run build -w dashboard
npm run start -w dashboard
```

- `INTERRUPTOR_API_URL`: the server URL, used by the proxy on the Next server side.
- `NEXT_PUBLIC_INTERRUPTOR_API_URL`: the public server URL, used by the Playground in the browser.
- `INTERRUPTOR_PROXY_SECRET`: optional, 32+ random characters, same value on the server. Set it only if a proxy in front of the dashboard writes the visitor's address at the end of `X-Forwarded-For`. Without it, the limit on wrong passwords counts all dashboard visitors as one address.

Serve the dashboard over HTTPS: in production the session cookie is `Secure`, and browsers do not keep it over plain HTTP. Only localhost is an exception, and not in Safari.

**SDK.** When you want to publish: `npm run build:sdk`, then `npm publish -w interruptor-sdk`.

## Next steps

- Key and ruleset caching, with event-based invalidation.
- Notification across replicas.
- Global audit log in the dashboard (the API already exists).
- Per-flag evaluation metrics.
- Java SDK, since the engine already exists in the server.
- Users screen in the dashboard (the API already exists).
- E2E tests with Playwright.
- Multivariate flags (out of scope for now).

## Structure

```text
interruptor/
├── server/               Java 21 + Spring Boot API (admin, client, SSE, Flyway)
├── sdk-js/               TypeScript SDK (interruptor-sdk), with React hook
├── dashboard/            Next.js + Tailwind dashboard and Playground
├── conformance/          cases.json: cases shared by Java and TypeScript
├── docs/                 Screenshots, animated demo and implementation plan
├── .github/workflows/    CI (server, Node, Docker)
└── docker-compose.yml    PostgreSQL 17 + server (prod profile)
```

## License

MIT. See [LICENSE](LICENSE).
