# Casos de conformidade

`cases.json` é a especificação executável da avaliação de flags. O servidor Java
(`server/src/test/java/dev/interruptor/evaluation/ConformanceTest.java`) e o SDK
TypeScript (`sdk-js/test/conformance.test.ts`) leem este mesmo arquivo. Se as duas
linguagens discordarem em qualquer caso, o CI quebra.

## Formato

- `hash.vectors`: vetores publicados do MurmurHash3 x86 de 32 bits (`input`, `seed`,
  `expected` sem sinal e `hex`). Garantem que as duas implementações do hash estão certas.
- `hash.buckets`: grupo (0 a 99) de pares `flagKey` + `userKey`, incluindo acentos, emoji
  e um emoji cortado ao meio (surrogate sem par, que vira U+FFFD nas duas linguagens).
- `cases`: `flag` (ou `null` para flag inexistente), `context`, `fallback` opcional e o
  resultado esperado `{ value, reason }`.

## Regras de avaliação

1. Flag inexistente → `fallback` (`FLAG_NOT_FOUND`).
2. Flag desligada → `false` (`DISABLED`).
3. Alguma regra não bate (as regras se combinam com E) → `defaultValue` (`TARGETING_MISS`).
4. Usuário dentro do rollout → `true` (`IN_ROLLOUT`).
5. Senão → `false` (`OUT_OF_ROLLOUT`).

Rollout: 100 libera todos; 0 ninguém; sem `userKey` fica de fora; senão
`murmur3_x86_32(UTF-8(flagKey + ":" + userKey), seed 0) % 100 < rolloutPercentage`.

Para acrescentar um caso, edite o JSON e rode as duas suítes:

```bash
npm test -w interruptor-sdk
cd server && ./mvnw test -Dtest=ConformanceTest
```
