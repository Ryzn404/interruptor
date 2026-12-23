#!/usr/bin/env bash
# Confere no PostgreSQL o que os testes com H2 não provam: travas, chaves repetidas, regras,
# auditoria e texto que o banco recusa. Usa o admin inicial e apaga o projeto que cria.
# Uso: INTERRUPTOR_ADMIN_PASSWORD=... bash .github/scripts/postgres-smoke.sh [url]
set -euo pipefail

api="${1:-http://localhost:8080}/api"
project="fumaca-$$"
projects="$api/admin/projects"
flag="$projects/$project/flags/promo"

login=$(curl -fsS "$api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"username\":\"admin\",\"password\":\"$INTERRUPTOR_ADMIN_PASSWORD\"}")
token=$(sed -E 's/.*"token":"([^"]+)".*/\1/' <<< "$login")

call() { # método url [json] [opções do curl]
  curl -sS -X "$1" "$2" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' \
    --data-binary @- "${@:4}" <<< "${3:-}"
}
status() { call "$1" "$2" "${3:-}" -o /dev/null -w '%{http_code}\n' | tr -d '\r'; }
five_at_once() { for _ in 1 2 3 4 5; do status "$@" & done | sort | xargs; }
expect() { # descrição esperado recebido
  if [[ "$2" == "$3" ]]; then echo "ok: $1"; else echo "FALHA: $1: esperava '$2', veio '$3'"; exit 1; fi
}

same='{"key":"promo","name":"Promoção 🎉"}'
expect 'mesmo projeto cinco vezes ao mesmo tempo' '201 409 409 409 409' \
  "$(five_at_once POST "$projects" "{\"key\":\"$project\",\"name\":\"Fumaça\"}")"
expect 'mesma flag cinco vezes ao mesmo tempo' '201 409 409 409 409' "$(five_at_once POST "$projects/$project/flags" "$same")"

for n in 1 2 3 4 5; do
  status POST "$projects/$project/environments" "{\"key\":\"qa-$n\",\"name\":\"QA\"}" &
  status POST "$projects/$project/flags" "{\"key\":\"flag-$n\",\"name\":\"Flag\"}" &
done | sort -u | xargs | { read -r seen; expect 'ambientes e flags criados juntos' '201' "$seen"; }
expect 'toda flag tem configuração em todo ambiente' "$((6 * 8))" \
  "$(call GET "$projects/$project/flags" | grep -o '"rolloutPercentage"' | wc -l | xargs)"

expect 'regra com acento e emoji' 200 \
  "$(status PATCH "$flag/environments/production" '{"enabled":true,"rules":[{"attribute":"cidade","operator":"in","values":["São Paulo","🚀"]}]}')"
key=$(call GET "$projects/$project/environments" | grep -oE 'int-production-[^"]+')
expect 'ruleset com a regra' 1 "$(curl -fsS "$api/client/ruleset" -H "X-SDK-Key: $key" | grep -c '"São Paulo","🚀"')"
expect 'caractere que o PostgreSQL não guarda' 400 "$(status POST "$projects" '{"key":"nulo","name":"a\u0000b"}')"

expect 'mesmo projeto apagado cinco vezes ao mesmo tempo' '204 404 404 404 404' "$(five_at_once DELETE "$projects/$project")"
history=$(call GET "$api/admin/audit?projectKey=$project&size=100" | grep -oE 'PROJECT_(CREATED|DELETED)' | xargs)
expect 'a auditoria continua depois do projeto' 'PROJECT_DELETED PROJECT_CREATED' "$history"
