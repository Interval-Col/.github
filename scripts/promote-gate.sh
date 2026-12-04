#!/usr/bin/env bash
# Aviso del promote: dice en el PR develop → main qué se lleva que alguien marcó como no listo.
#
#   (a) PR mergeados con la etiqueta `bloquea-promote` que están en la cabeza del PR y no en la base.
#   (b) Casillas sin marcar en la sección «Antes de mergear» del cuerpo del PR.
#
# Por defecto solo avisa (ENFORCE=false): el promote se lleva todo develop, así que bloquearlo
# frenaría también a quien sí necesita desplegar. Lo que no está listo entra apagado detrás de
# una bandera (BRANCHING-AND-DEPLOY.md §What is not ready ships switched off).
#
# El aviso sale en el resumen del job y, además, como UN comentario fijo en el PR, que se crea o
# se actualiza en cada corrida: un check verde nadie lo abre, el hilo del PR sí se lee.
#
# Variables: REPO, HEAD_SHA, BASE_REF, y PR o PR_BODY_FILE (este último para probar en local:
# sin PR no se publica nada, se imprime el comentario).
# Opcionales: LABEL (default bloquea-promote), ENFORCE (default false).
# Si la API o git fallan, el job falla: un aviso que no se pudo calcular no se da por bueno. La
# única excepción es el 403 al ESCRIBIR el comentario (el caller dio `pull-requests: read`): ahí
# queda un warning y el aviso sigue en el resumen del job.
set -euo pipefail

LABEL="${LABEL:-bloquea-promote}"
ENFORCE="${ENFORCE:-false}"
SUMMARY="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
PR="${PR:-}"
MARKER='<!-- promote-gate -->'
BOT='github-actions[bot]'
CLEAN='✓ El promote no lleva nada marcado como no listo.'
findings=()

# Los comandos de workflow interpretan % y saltos de línea; se escapan para que el texto
# del PR no se lea como otro comando.
escape() { local s="${1//'%'/'%25'}"; s="${s//$'\r'/}"; printf '%s' "${s//$'\n'/'%0A'}"; }

# En el comentario, una @ del texto de una casilla notificaría a esa persona: se corta con un
# espacio de ancho cero, que se ve igual.
no_mentions() { printf '%s' "${1//@/@$'\u200b'}"; }

# (a) Sin --base: cuenta también un PR apilado sobre otra rama; lo que decide es la ascendencia.
labeled=$(gh pr list --repo "$REPO" --state merged --label "$LABEL" --limit 200 \
  --json number,title,mergeCommit \
  --jq '.[] | select(.mergeCommit != null) | [.number, .mergeCommit.oid, .title] | @tsv')

while IFS=$'\t' read -r number sha title; do
  [ -n "$number" ] || continue
  # Exit 1 = no es ancestro; 128 = el commit no está en el clon, así que tampoco está en la cabeza.
  if git merge-base --is-ancestor "$sha" "$HEAD_SHA" 2>/dev/null \
     && ! git merge-base --is-ancestor "$sha" "origin/$BASE_REF"; then
    findings+=("#$number $title — tiene la etiqueta «$LABEL»")
  fi
done <<< "$labeled"

# (b) El cuerpo se lee en vivo: al volver a correr el job, el del evento es el viejo.
if [ -n "${PR_BODY_FILE:-}" ]; then
  body=$(cat "$PR_BODY_FILE")
else
  body=$(gh api "repos/$REPO/pulls/$PR" --jq '.body // ""')
fi

while IFS= read -r box; do
  [ -n "$box" ] && findings+=("Casilla sin marcar: $box")
done < <(printf '%s\n' "$body" | tr -d '\r' | awk '
  /^#+[[:space:]]/ { inside = ($0 ~ /[Aa]ntes de mergear/); next }
  inside && sub(/^[[:space:]]*[-*][[:space:]]+\[[[:space:]]\][[:space:]]*/, "") { print }')

report() {
  echo "### Este promote lleva algo marcado como no listo para prod"
  echo
  for f in "${findings[@]}"; do echo "- $f"; done
  echo
  echo "Si eso ya está apagado detrás de una bandera, puede salir. Si no, quien lo hizo lo apaga,"
  echo "o quita la etiqueta y marca la casilla cuando ya esté listo."
}

if [ ${#findings[@]} -eq 0 ]; then
  echo "$CLEAN"
  comment="$MARKER"$'\n'"$CLEAN"
else
  report >> "$SUMMARY"
  for f in "${findings[@]}"; do
    if [ "$ENFORCE" = "true" ]; then echo "::error::$(escape "$f")"; else echo "::warning::$(escape "$f")"; fi
  done
  comment="$MARKER"$'\n'"$(no_mentions "$(report)")"
fi

# El comentario fijo. En local (sin PR) solo se imprime.
if [ -z "$PR" ]; then
  printf '\n--- comentario que se publicaría ---\n%s\n' "$comment"
else
  # La búsqueda (lectura) es estricta. Si hubiera más de uno con la marca, se usa el más viejo.
  # Sin `| head`: con pipefail, un SIGPIPE de gh tumbaría el job.
  existing=$(gh api --paginate "repos/$REPO/issues/$PR/comments" \
    --jq ".[] | select(.user.login == \"$BOT\" and (.body | startswith(\"$MARKER\"))) | .id")
  existing="${existing%%$'\n'*}"
  if [ -z "$existing" ] && [ ${#findings[@]} -eq 0 ]; then
    : # nunca hubo aviso: un «todo bien» no merece comentario
  else
    if [ -n "$existing" ]; then
      method=PATCH; path="repos/$REPO/issues/comments/$existing"
    else
      method=POST; path="repos/$REPO/issues/$PR/comments"
    fi
    if ! out=$(gh api -X "$method" "$path" -f body="$comment" 2>&1 >/dev/null); then
      # Solo este texto: el límite de tasa secundario también es un 403 y ese sí debe fallar.
      if grep -q 'Resource not accessible by integration' <<< "$out"; then
        echo "::warning::El aviso no se pudo publicar como comentario: el caller necesita pull-requests: write en el job. Queda en el resumen del job."
      else
        echo "$out" >&2
        exit 1
      fi
    fi
  fi
fi

[ ${#findings[@]} -gt 0 ] && [ "$ENFORCE" = "true" ] && exit 1
exit 0
