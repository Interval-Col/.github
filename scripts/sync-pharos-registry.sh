#!/usr/bin/env bash
# =============================================================================
# sync-pharos-registry.sh — copy the shared Pháros design-system foundation
# into a consuming app (RFC 0008 Q3: copy-in registry, NOT a runtime package).
#
# Syncs: tokens.css (+ .sha256 drift sidecar) · the gate scripts (check-*.mjs)
#        · eslint.config.mjs template · pharos-lint-check.yml (its working-directory
#        + pnpm cache path auto-set to the app's FE subdir) · registry/app/**.
#
# Does NOT overwrite: the app's .pre-commit-config.yaml or main ci.yml (those
# carry org policy hooks and backend/test jobs — see pre-commit.snippet.yaml).
#
# Components: registry/app/** (the live beacon now; shell / AppLogo / ui primitives
# as they land) is mirrored into the consuming app's app/** at the same paths.
#
# Usage:
#   scripts/sync-pharos-registry.sh [--dry-run] <app-fe-dir> [repo-root]
#
#   <app-fe-dir>   The directory that CONTAINS app/ (e.g. frontend,
#                  lab-qc/frontend, or the repo root for single-app repos
#                  like admission-patient). REQUIRED.
#   [repo-root]    Where .github/workflows/ lives. Defaults to <app-fe-dir>
#                  (correct for single-app repos). Pass the repo root for
#                  monorepos (e.g. the checkout root when fe is under frontend/).
#   --dry-run      Print what WOULD be copied; write nothing.
#   --add <path>   Adopt a NEW registry file (without it, only what you already
#                  have is refreshed).
#   --persona-dir <dir>
#                  Also refresh the shared persona fragment into that backend chat
#                  dir (chat-contract H9).
#   --embedder-dir <dir>
#                  Also refresh the shared KB embedder (registry/corpus/kb_embedder.py)
#                  into that backend chat dir — the ONE embedder every Nerea uses
#                  (plan nerea-con-conocimiento, task 3.1). Never edit the copy.
#   --persona <name>
#                  WHICH shared persona to copy: `nerea` (default) or `sol`.
#                  ⚠️ The default is what keeps older callers working — it is not a
#                  statement that Nerea is the only persona.
# =============================================================================
set -euo pipefail

REGISTRY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../brands/pharos_brand/registry" && pwd)"

# ── Argument parsing ─────────────────────────────────────────────────────────
DRY_RUN=false
POSITIONAL=()
ADD_LIST=()          # --add <relpath>: adopt a NEW registry file (else: refresh what you have)
PERSONA_DIR=""       # --persona-dir <backend-chat-dir>: refresh the persona fragment there
EMBEDDER_DIR=""      # --embedder-dir <backend-chat-dir>: refresh kb_embedder.py there
PERSONA="nerea"      # --persona <name>: WHICH shared persona (nerea | sol). Default keeps
                     # every existing caller working unchanged.
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)        DRY_RUN=true; shift ;;
    --add)            ADD_LIST+=("$2"); shift 2 ;;
    --add=*)          ADD_LIST+=("${1#--add=}"); shift ;;
    --persona-dir)    PERSONA_DIR="$2"; shift 2 ;;
    --persona-dir=*)  PERSONA_DIR="${1#--persona-dir=}"; shift ;;
    --embedder-dir)   EMBEDDER_DIR="$2"; shift 2 ;;
    --embedder-dir=*) EMBEDDER_DIR="${1#--embedder-dir=}"; shift ;;
    --persona)        PERSONA="$2"; shift 2 ;;
    --persona=*)      PERSONA="${1#--persona=}"; shift ;;
    *)                POSITIONAL+=("$1"); shift ;;
  esac
done

APP_FE_DIR="${POSITIONAL[0]:?usage: sync-pharos-registry.sh [--dry-run] <app-fe-dir> [repo-root]}"
REPO_ROOT="${POSITIONAL[1]:-$APP_FE_DIR}"

if [[ ! -d "$APP_FE_DIR" ]]; then
  echo "error: app-fe-dir not found: $APP_FE_DIR" >&2
  exit 1
fi
if [[ ! -d "$REPO_ROOT" ]]; then
  echo "error: repo-root not found: $REPO_ROOT" >&2
  exit 1
fi

# Resolve to absolute paths so the monorepo FE-subdir can be derived.
APP_FE_DIR="$(cd "$APP_FE_DIR" && pwd)"
REPO_ROOT="$(cd "$REPO_ROOT" && pwd)"

# FE dir relative to the repo root — drives the copied workflow's
# working-directory + pnpm cache-dependency-path, so the CI works for monorepos
# (e.g. lab-qc/frontend, frontend) AND single-app repos (FE_REL=".") with NO
# manual patching that a re-sync would clobber.
if [[ "$APP_FE_DIR" == "$REPO_ROOT" ]]; then
  FE_REL="."
else
  FE_REL="${APP_FE_DIR#"$REPO_ROOT/"}"
  if [[ "$FE_REL" == /* || "$FE_REL" == "$APP_FE_DIR" ]]; then
    echo "error: app-fe-dir ($APP_FE_DIR) is not inside repo-root ($REPO_ROOT)" >&2
    exit 1
  fi
fi

# ── Copy helper ──────────────────────────────────────────────────────────────
copy_file() {
  local src="$1"
  local dest="$2"
  if [[ "$DRY_RUN" == "true" ]]; then
    echo "[dry-run] would copy: $src -> $dest"
  else
    mkdir -p "$(dirname "$dest")"
    cp "$src" "$dest"
    echo "synced: $src -> $dest"
  fi
}

# ── 1. tokens.css ────────────────────────────────────────────────────────────
copy_file \
  "$REGISTRY_DIR/tokens.css" \
  "$APP_FE_DIR/app/assets/css/pharos-tokens.css"

# ── 1b. token-drift sidecar — sha256 of the registry source (check-token-drift) ─
TOKENS_SHA_DEST="$APP_FE_DIR/app/assets/css/pharos-tokens.css.sha256"
if [[ "$DRY_RUN" == "true" ]]; then
  echo "[dry-run] would write: $TOKENS_SHA_DEST"
else
  ( cd "$REGISTRY_DIR" && shasum -a 256 tokens.css | awk '{print $1}' ) > "$TOKENS_SHA_DEST"
  echo "wrote:  $TOKENS_SHA_DEST"
fi

# ── 2. Gate scripts ──────────────────────────────────────────────────────────
for script in "$REGISTRY_DIR/scripts"/check-*.mjs; do
  copy_file "$script" "$APP_FE_DIR/scripts/$(basename "$script")"
done

# ── 3. ESLint config template ────────────────────────────────────────────────
copy_file \
  "$REGISTRY_DIR/eslint.config.mjs" \
  "$APP_FE_DIR/eslint.config.mjs"

# ── 4. Dedicated lint-check workflow (working-directory parameterized per app) ─
# Single-app repos keep the template's `.`; monorepos get FE_REL substituted in,
# so the copied CI runs in the right dir + caches the right lockfile.
WORKFLOW_SRC="$REGISTRY_DIR/.github/workflows/pharos-lint-check.yml"
WORKFLOW_DEST="$REPO_ROOT/.github/workflows/pharos-lint-check.yml"
if [[ "$DRY_RUN" == "true" ]]; then
  echo "[dry-run] would copy: $WORKFLOW_SRC -> $WORKFLOW_DEST (working-directory=$FE_REL)"
elif [[ "$FE_REL" == "." ]]; then
  mkdir -p "$(dirname "$WORKFLOW_DEST")"
  cp "$WORKFLOW_SRC" "$WORKFLOW_DEST"
  echo "synced: $WORKFLOW_SRC -> $WORKFLOW_DEST (working-directory=.)"
else
  mkdir -p "$(dirname "$WORKFLOW_DEST")"
  sed -e "s#working-directory: \.#working-directory: $FE_REL#g" \
      -e "s#cache-dependency-path: pnpm-lock\.yaml#cache-dependency-path: $FE_REL/pnpm-lock.yaml#g" \
      "$WORKFLOW_SRC" > "$WORKFLOW_DEST"
  echo "synced: $WORKFLOW_SRC -> $WORKFLOW_DEST (working-directory=$FE_REL)"
fi

# ── 4b. Component tree — "refresh what you have" (adoption-aware) ──────────────
# Mirrors registry/app/** into the app's app/**, but ONLY the files the app has
# already ADOPTED (present in app/) — plus any `--add <relpath>` — so a selective
# consumer isn't force-fed the whole registry. Three file categories:
#   • verbatim  → refreshed + recorded in the drift manifest (Lock 3).
#   • scaffold  → app-owned after first adoption (the EntityLookup presets, the
#                 AppLogo, the shell layout, the menu example, the health-beacon
#                 plugin). Never overwritten, never in the manifest.
#   • adapted   → a shared primitive an app deliberately tuned, marked in-file
#                 with `pharos-registry:keep`. Preserved (not overwritten),
#                 excluded from the manifest — the documented escape hatch (e.g.
#                 finance-lch's denser SearchableSelect anchor).
# 🔴 LA LISTA VIVE EN `registry/scaffold.txt`, NO ACÁ, y eso no es organización: la leen DOS
# programas —este script y `registry/scripts/check-registry-fresh.mjs`, que desde 2026-09-26
# falla si un archivo adoptado no tiene entrada en el manifiesto—. Escrita dos veces, la
# primera divergencia entre las copias reabre el hueco que el portón existe para cerrar.
SCAFFOLD_LIST_FILE="$REGISTRY_DIR/scaffold.txt"
SCAFFOLD_SKIP_RELPATHS=()
if [[ -f "$SCAFFOLD_LIST_FILE" ]]; then
  while IFS= read -r line; do
    line="${line%%$'\r'}"
    [[ -z "${line// }" || "${line#"${line%%[![:space:]]*}"}" == \#* ]] && continue
    SCAFFOLD_SKIP_RELPATHS+=("$line")
  done < "$SCAFFOLD_LIST_FILE"
else
  # Fallar cerrado: sin la lista no se puede distinguir andamiaje de archivo normal, y
  # adivinar sobrescribiría el logo o el layout de la app.
  echo "ERROR: falta $SCAFFOLD_LIST_FILE — sin la lista de andamiaje no se sincroniza." >&2
  exit 2
fi

KEEP_MARKER="pharos-registry:keep"

is_scaffold() {
  local rel="$1" s
  for s in "${SCAFFOLD_SKIP_RELPATHS[@]}"; do [[ "$rel" == "$s" ]] && return 0; done
  return 1
}
is_added() {
  local rel="$1" a
  [[ ${#ADD_LIST[@]} -eq 0 ]] && return 1
  for a in "${ADD_LIST[@]}"; do [[ "$rel" == "$a" ]] && return 0; done
  return 1
}

# ── Companion files — "importer:sibling" ───────────────────────────────────────
# A registry component that imports a sibling must NEVER land without it: this sync is
# adoption-aware, so an app that adopted the importer but never `--add`'d the sibling would get the
# importer refreshed and the sibling silently skipped — a broken import, at the next routine sync,
# with no flag flipped by anyone. So the sibling FOLLOWS the importer: if the importer is present in
# the app (or is being --add'd this run), the sibling comes too, whether or not anyone remembered it.
COMPANIONS=(
  "components/PharosHelpChat.vue:components/PharosChatAvatar.vue"   # imports ./PharosChatAvatar.vue
  # La marca de verificación (PROT-SW-001) viaja en cuatro piezas y ninguna sirve sola:
  # el componente importa el vocabulario, y el composable puente lee el manifiesto de la app.
  # `verification.manifest.ts` lleva `pharos-registry:keep` EN EL ARCHIVO, así que aterriza
  # una sola vez (con su plantilla comentada) y a partir de ahí es de la app — un re-sync
  # ya nunca se lleva por delante las vistas que Calidad declaró ahí.
  "components/ViewVerification.vue:lib/verification.ts"
  "components/ViewVerification.vue:composables/useViewVerification.ts"
  "components/ViewVerification.vue:verification.manifest.ts"
  "components/ViewVerificationMark.vue:lib/verification.ts"
  "components/ViewVerificationMark.vue:composables/useViewVerification.ts"
  "components/ViewVerificationMark.vue:verification.manifest.ts"
  # `RoleCapabilityMatrix` es el panel de «Permisos por rol» de RFC 0016 C9, y no sirve
  # solo: importa el CLIENTE de la API de admin y tres primitivas. Sin estas entradas, un
  # `--add` del componente lo entregaba SIN sus hermanos — import roto, en silencio, y de
  # nuevo en cada re-sync rutinario. Medido el 2026-08-20 al adoptarlo en biuman-lis: de
  # los seis imports del componente, `lib/pharosAdminApi.ts` y `components/ui/badge` no
  # llegaban.
  #
  # ⚠️ `components/ui/input` NO va acá a propósito: es la única de las cinco primitivas que
  # DIFIERE entre finance-lch, lab-qc y biuman-lis (cada app la tuneó), así que es de la
  # app y es un PRERREQUISITO, no un compañero. Si falta, el componente no compila y hay
  # que generarla con shadcn en la app. `button` y `collapsible` ya viajan porque el
  # registry las trae y las apps las adoptaron.
  "components/ui/role-capability-matrix/RoleCapabilityMatrix.vue:components/ui/role-capability-matrix/index.ts"
  "components/ui/role-capability-matrix/RoleCapabilityMatrix.vue:lib/pharosAdminApi.ts"
  "components/ui/role-capability-matrix/RoleCapabilityMatrix.vue:components/ui/badge/Badge.vue"
  "components/ui/role-capability-matrix/RoleCapabilityMatrix.vue:components/ui/badge/index.ts"
  "components/ui/role-capability-matrix/RoleCapabilityMatrix.vue:components/ui/checkbox/Checkbox.vue"
  "components/ui/role-capability-matrix/RoleCapabilityMatrix.vue:components/ui/checkbox/index.ts"
  # ConsentSignature (RFC 0030): the signing surface pulls its registry
  # primitives + the shared cn() helper. input/label/select are shadcn-nuxt
  # generated per app (not in the registry) — the adopter runs `shadcn add`.
  "components/ui/consent-signature/ConsentSignature.vue:components/ui/consent-signature/SignaturePad.vue"
  "components/ui/consent-signature/ConsentSignature.vue:components/ui/consent-signature/types.ts"
  "components/ui/consent-signature/ConsentSignature.vue:components/ui/consent-signature/index.ts"
  "components/ui/consent-signature/ConsentSignature.vue:components/ui/button/Button.vue"
  "components/ui/consent-signature/ConsentSignature.vue:components/ui/button/index.ts"
  "components/ui/consent-signature/ConsentSignature.vue:components/ui/checkbox/Checkbox.vue"
  "components/ui/consent-signature/ConsentSignature.vue:components/ui/checkbox/index.ts"
  "components/ui/consent-signature/ConsentSignature.vue:lib/utils.ts"
  # MultiSelect: a Popover of Checkbox rows behind a Button trigger. Without these, an
  # `--add` of the component would land it with broken imports.
  "components/ui/multi-select/MultiSelect.vue:components/ui/multi-select/index.ts"
  "components/ui/multi-select/MultiSelect.vue:components/ui/popover/Popover.vue"
  "components/ui/multi-select/MultiSelect.vue:components/ui/popover/PopoverAnchor.vue"
  "components/ui/multi-select/MultiSelect.vue:components/ui/popover/PopoverContent.vue"
  "components/ui/multi-select/MultiSelect.vue:components/ui/popover/PopoverTrigger.vue"
  "components/ui/multi-select/MultiSelect.vue:components/ui/popover/index.ts"
  "components/ui/multi-select/MultiSelect.vue:components/ui/checkbox/Checkbox.vue"
  "components/ui/multi-select/MultiSelect.vue:components/ui/checkbox/index.ts"
  "components/ui/multi-select/MultiSelect.vue:components/ui/button/Button.vue"
  "components/ui/multi-select/MultiSelect.vue:components/ui/button/index.ts"
  "components/ui/multi-select/MultiSelect.vue:lib/utils.ts"
  # IdentidadPaciente reads the reveal context; without it the import breaks.
  "components/ui/identidad-paciente/IdentidadPaciente.vue:composables/useRevelado.ts"
  # MapaBase (RFC 0043 R1): its types and barrel, the pure lib it draws from, and the Button
  # and Icon of its Mapa/Tabla toggle. The npm deps (maplibre-gl, pmtiles, @protomaps/basemaps)
  # are the adopting app's own `pnpm add` — see mapa-base.md.
  "components/ui/mapa-base/MapaBase.vue:components/ui/mapa-base/index.ts"
  "components/ui/mapa-base/MapaBase.vue:components/ui/mapa-base/types.ts"
  "components/ui/mapa-base/MapaBase.vue:lib/mapa.ts"
  "components/ui/mapa-base/MapaBase.vue:components/ui/button/Button.vue"
  "components/ui/mapa-base/MapaBase.vue:components/ui/button/index.ts"
  "components/ui/mapa-base/MapaBase.vue:components/ui/icon/Icon.vue"
  "components/ui/mapa-base/MapaBase.vue:components/ui/icon/icons.ts"
  "components/ui/mapa-base/MapaBase.vue:components/ui/icon/index.ts"
  "components/ui/mapa-base/MapaBase.vue:lib/utils.ts"
  # Eventos de Pháros · Organización (plan 2.4): el botón con su panel lateral, el formulario suelto y
  # el panel del proceso comparten tipos, barrel y cliente. Sin npm nuevo. Spec: components/ui/eventos/README.md.
  "components/ui/eventos/ReportarEvento.vue:components/ui/eventos/types.ts"
  "components/ui/eventos/ReportarEvento.vue:components/ui/eventos/index.ts"
  "components/ui/eventos/ReportarEvento.vue:lib/eventosApi.ts"
  "components/ui/eventos/ReportarEvento.vue:components/ui/button/Button.vue"
  "components/ui/eventos/ReportarEvento.vue:components/ui/button/index.ts"
  "components/ui/eventos/ReportarEvento.vue:lib/utils.ts"
  "components/ui/eventos/ReportarEvento.vue:components/ui/eventos/EventoFormulario.vue"
  "components/ui/eventos/ReportarEvento.vue:components/ui/sheet/Sheet.vue"
  "components/ui/eventos/ReportarEvento.vue:components/ui/sheet/SheetContent.vue"
  "components/ui/eventos/ReportarEvento.vue:components/ui/sheet/SheetDescription.vue"
  "components/ui/eventos/ReportarEvento.vue:components/ui/sheet/SheetHeader.vue"
  "components/ui/eventos/ReportarEvento.vue:components/ui/sheet/SheetOverlay.vue"
  "components/ui/eventos/ReportarEvento.vue:components/ui/sheet/SheetTitle.vue"
  "components/ui/eventos/ReportarEvento.vue:components/ui/sheet/index.ts"
  "components/ui/eventos/EventoFormulario.vue:components/ui/eventos/types.ts"
  "components/ui/eventos/EventoFormulario.vue:components/ui/eventos/index.ts"
  "components/ui/eventos/EventoFormulario.vue:lib/eventosApi.ts"
  "components/ui/eventos/EventoFormulario.vue:components/ui/button/Button.vue"
  "components/ui/eventos/EventoFormulario.vue:components/ui/button/index.ts"
  "components/ui/eventos/EventoFormulario.vue:lib/utils.ts"
  "components/ui/eventos/EventosDeMiProceso.vue:components/ui/eventos/types.ts"
  "components/ui/eventos/EventosDeMiProceso.vue:components/ui/eventos/index.ts"
  "components/ui/eventos/EventosDeMiProceso.vue:lib/eventosApi.ts"
  "components/ui/eventos/EventosDeMiProceso.vue:components/ui/button/Button.vue"
  "components/ui/eventos/EventosDeMiProceso.vue:components/ui/button/index.ts"
  "components/ui/eventos/EventosDeMiProceso.vue:lib/utils.ts"
  "components/ui/eventos/EventosDeMiProceso.vue:components/ui/badge/Badge.vue"
  "components/ui/eventos/EventosDeMiProceso.vue:components/ui/badge/index.ts"
  # «Registrar una PQR» (plan PQR, 4.1): el botón con su panel, el formulario, tipos, barrel y cliente.
  # El cliente reusa la base y la lectura de errores del de eventos, y la sede sale de los tipos de eventos.
  # Spec: components/ui/pqr/README.md. Sin npm nuevo.
  "components/ui/pqr/RegistrarPqr.vue:components/ui/pqr/types.ts"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/pqr/index.ts"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/pqr/PqrFormulario.vue"
  "components/ui/pqr/RegistrarPqr.vue:lib/pqrApi.ts"
  "components/ui/pqr/RegistrarPqr.vue:lib/eventosApi.ts"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/eventos/types.ts"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/button/Button.vue"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/button/index.ts"
  "components/ui/pqr/RegistrarPqr.vue:lib/utils.ts"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/sheet/Sheet.vue"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/sheet/SheetClose.vue"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/sheet/SheetContent.vue"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/sheet/SheetDescription.vue"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/sheet/SheetFooter.vue"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/sheet/SheetHeader.vue"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/sheet/SheetOverlay.vue"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/sheet/SheetTitle.vue"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/sheet/SheetTrigger.vue"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/sheet/index.ts"
  "components/ui/pqr/PqrFormulario.vue:components/ui/pqr/types.ts"
  "components/ui/pqr/PqrFormulario.vue:lib/pqrApi.ts"
  "components/ui/pqr/PqrFormulario.vue:lib/eventosApi.ts"
  "components/ui/pqr/PqrFormulario.vue:components/ui/eventos/types.ts"
  "components/ui/pqr/PqrFormulario.vue:components/ui/button/Button.vue"
  "components/ui/pqr/PqrFormulario.vue:components/ui/button/index.ts"
  "components/ui/pqr/PqrFormulario.vue:lib/utils.ts"
  # AccionesGlobales: el bloque de acciones del pie del sidebar, UNO para todas las apps (plan PQR, 4.1).
  # Va con TODO su árbol, no solo con sus imports directos: el sync recorre los archivos en orden y un
  # compañero de un compañero que todavía no se copió quedaría fuera en la primera adopción.
  # El sidebar entra solo por `sidebar/utils.ts` (el contexto); el resto del sidebar es de la app.
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/acciones-globales/index.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/sidebar/utils.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/eventos/ReportarEvento.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/eventos/EventoFormulario.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/eventos/index.ts"
  # El barrel de eventos exporta también el panel del proceso: sin él (y su badge), el index apuntaría a
  # un archivo que no llegó.
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/eventos/EventosDeMiProceso.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/badge/Badge.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/badge/index.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/pqr/RegistrarPqr.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/pqr/types.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/pqr/index.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/pqr/PqrFormulario.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:lib/pqrApi.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:lib/eventosApi.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/eventos/types.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/button/Button.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/button/index.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:lib/utils.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/sheet/Sheet.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/sheet/SheetClose.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/sheet/SheetContent.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/sheet/SheetDescription.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/sheet/SheetFooter.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/sheet/SheetHeader.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/sheet/SheetOverlay.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/sheet/SheetTitle.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/sheet/SheetTrigger.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/sheet/index.ts"
  # El ícono por omisión va por el <Icon> único (RFC 0008): su componente, su lista y el safelist de
  # Tailwind que lo hace pintar. Sin npm nuevo si la app ya usa <Icon>; si no, ver ui/icon (las tres
  # dependencias @iconify) y el @import de pharos-icons.css en main.css.
  "components/ui/eventos/ReportarEvento.vue:components/ui/icon/Icon.vue"
  "components/ui/eventos/ReportarEvento.vue:components/ui/icon/icons.ts"
  "components/ui/eventos/ReportarEvento.vue:components/ui/icon/index.ts"
  "components/ui/eventos/ReportarEvento.vue:assets/css/pharos-icons.css"
  "components/ui/eventos/ReportarEvento.vue:assets/css/iconify-tw-plugin.cjs"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/icon/Icon.vue"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/icon/icons.ts"
  "components/ui/pqr/RegistrarPqr.vue:components/ui/icon/index.ts"
  "components/ui/pqr/RegistrarPqr.vue:assets/css/pharos-icons.css"
  "components/ui/pqr/RegistrarPqr.vue:assets/css/iconify-tw-plugin.cjs"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/icon/Icon.vue"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/icon/icons.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:components/ui/icon/index.ts"
  "components/ui/acciones-globales/AccionesGlobales.vue:assets/css/pharos-icons.css"
  "components/ui/acciones-globales/AccionesGlobales.vue:assets/css/iconify-tw-plugin.cjs"
  # El `index.ts` del diálogo exporta `DialogBody` desde #355: una app que ya tiene el
  # diálogo recibe el index nuevo en el re-sync, y sin esta entrada el import apuntaría a
  # un archivo que no llegó.
  "components/ui/dialog/index.ts:components/ui/dialog/DialogBody.vue"
)
is_companion_required() {
  local rel="$1" pair importer companion
  for pair in "${COMPANIONS[@]}"; do
    importer="${pair%%:*}"; companion="${pair##*:}"
    [[ "$rel" == "$companion" ]] || continue
    [[ -f "$APP_FE_DIR/app/$importer" ]] && return 0   # importer already adopted
    is_added "$importer" && return 0                   # importer being added right now
  done
  return 1
}

MANIFEST_DEST="$APP_FE_DIR/app/assets/pharos-registry.sha256"
MANIFEST_TMP="$(mktemp)"
if [[ -d "$REGISTRY_DIR/app" ]]; then
  while IFS= read -r src; do
    rel="${src#"$REGISTRY_DIR/app/"}"
    dest="$APP_FE_DIR/app/$rel"
    # scaffold → app-owned, never touched
    if is_scaffold "$rel"; then
      [[ -f "$dest" ]] && echo "skip (app-owned scaffold): $rel"
      continue
    fi
    # not adopted (absent), not explicitly --add'd, and not required by an adopted importer → leave out
    if [[ ! -f "$dest" ]] && ! is_added "$rel" && ! is_companion_required "$rel"; then
      continue
    fi
    # pulled in only because an adopted component imports it — say so, it wasn't asked for
    if [[ ! -f "$dest" ]] && ! is_added "$rel" && is_companion_required "$rel"; then
      echo "companion (required by an adopted component): $rel"
    fi
    # SEED → el registry marca el ARCHIVO FUENTE con $KEEP_MARKER: no es un contrato, es
    # una plantilla que la app llena y hace suya (p. ej. verification.manifest.ts, donde
    # Calidad declara qué vista está en verificación y quién responde). Se copia una vez y
    # nunca se registra en el manifiesto de drift — registrarla haría que Lock 3 prohibiera
    # justo la edición para la que existe. Sin esta rama, el `keep` del destino llegaba
    # tarde: en la PRIMERA copia el destino no existe, así que se copiaba Y se registraba,
    # y el primer PR de la app que la editara salía DRIFTED. (Medido en pharos-lis#323.)
    if grep -qF "$KEEP_MARKER" "$src" 2>/dev/null; then
      if [[ -f "$dest" ]]; then
        echo "seed (app-owned, ya presente): $rel"
      else
        copy_file "$src" "$dest"
        echo "seed (plantilla, la app la hace suya): $rel"
      fi
      continue
    fi
    # adopted-but-adapted → preserve the app's version, keep it out of the manifest
    if [[ -f "$dest" ]] && grep -qF "$KEEP_MARKER" "$dest" 2>/dev/null; then
      echo "keep (app adaptation, $KEEP_MARKER): $rel"
      continue
    fi
    # verbatim → refresh + record in the drift manifest
    copy_file "$src" "$dest"
    printf '%s  %s\n' "$(shasum -a 256 "$src" | awk '{print $1}')" "$rel" >> "$MANIFEST_TMP"
  done < <(find "$REGISTRY_DIR/app" -type f | sort)
fi

# ── 4c. Registry drift manifest (check-registry-drift / RFC 0016 Lock 3) ──────
# sha256 of every VERBATIM file this sync refreshed (scaffold + adapted excluded)
# so Lock 3 flags a hand-edit WITHOUT false MISSING on un-adopted files.
if [[ "$DRY_RUN" == "true" ]]; then
  echo "[dry-run] would write registry drift manifest: $MANIFEST_DEST ($(grep -c . "$MANIFEST_TMP" 2>/dev/null || echo 0) entries)"
  rm -f "$MANIFEST_TMP"
else
  mkdir -p "$(dirname "$MANIFEST_DEST")"
  sort "$MANIFEST_TMP" > "$MANIFEST_DEST"
  rm -f "$MANIFEST_TMP"
  echo "wrote:  $MANIFEST_DEST ($(grep -c . "$MANIFEST_DEST") entries)"
fi

# ── 4d. Shared persona fragment (backend, chat-contract H9) ───────────────────
# The BE half of the persona: registry/prompts/<persona>_persona.py is copied
# verbatim into the app's backend chat dir (--persona-dir). Enforcement is NOT
# Lock 3 (that manifest is FE-scoped): chat-contract-check H9 compares the app copy
# byte-for-byte against the registry canon when the manifest declares that persona.
#
# 🔴 **There are TWO shared personas since 2026-09-20, and this used to know one.**
# It hard-coded nerea_persona.py, so the only way to propagate Sol was copying the
# file by hand — which is precisely how her canon and the registry drifted for six
# days without a sound. --persona defaults to nerea, so every existing caller is
# unaffected.
if [[ -n "$PERSONA_DIR" ]]; then
  if [[ ! -d "$PERSONA_DIR" ]]; then
    echo "error: --persona-dir not found: $PERSONA_DIR" >&2
    exit 1
  fi
  PERSONA_SRC="$REGISTRY_DIR/prompts/${PERSONA}_persona.py"
  if [[ ! -f "$PERSONA_SRC" ]]; then
    # 🪤 A typo here would otherwise copy nothing and exit 0 — the app would keep an
    # old fragment and look synced. Name what exists instead of failing blankly.
    echo "error: unknown persona '${PERSONA}' — no $(basename "$PERSONA_SRC") in the registry." >&2
    echo "       available:" >&2
    for f in "$REGISTRY_DIR"/prompts/*_persona.py; do
      [[ -f "$f" ]] && echo "         $(basename "$f" _persona.py)" >&2
    done
    exit 1
  fi
  copy_file "$PERSONA_SRC" "$PERSONA_DIR/${PERSONA}_persona.py"
fi

# The shared KB embedder travels exactly like the persona: byte-for-byte, into the
# backend chat dir, never edited there (chat-contract H11 compares its sha256 and FAILS on drift).
if [[ -n "$EMBEDDER_DIR" ]]; then
  if [[ ! -d "$EMBEDDER_DIR" ]]; then
    echo "error: --embedder-dir not found: $EMBEDDER_DIR" >&2
    exit 1
  fi
  copy_file "$REGISTRY_DIR/corpus/kb_embedder.py" "$EMBEDDER_DIR/kb_embedder.py"
fi

# ── 5. Pre-commit: never overwrite — print merge instructions ─────────────────
echo
echo "─────────────────────────────────────────────────────────────────────────"
echo "pre-commit: DO NOT overwrite the app's .pre-commit-config.yaml."
echo "  Merge the block from:"
echo "    $REGISTRY_DIR/pre-commit.snippet.yaml"
echo "  into: $REPO_ROOT/.pre-commit-config.yaml"
echo "─────────────────────────────────────────────────────────────────────────"

# ── 6. Manual follow-ups ──────────────────────────────────────────────────────
echo
echo "Manual follow-ups required in the app:"
echo
echo "  a) Import the registry CSS in app/assets/css/main.css:"
echo "       @import \"./pharos-tokens.css\";       /* token contract */"
echo "       @import \"./pharos-components.css\";   /* component layer (pilot light, …) */"
echo "       @import \"./pharos-icons.css\";        /* <Icon> safelist + @iconify plugin */"
echo
echo "  a2) Component-library adoption deps (per primitive used):"
echo "       <Icon>      → pnpm add -D @iconify-json/lucide @iconify-json/material-symbols @iconify/tailwind"
echo "       <DatePicker>→ pnpm add @internationalized/date"
echo "       (per-collection icon pkgs only — never @iconify/json; check-fe-bloat-safe)"
echo
echo "  b) Load the four Pháros fonts (via @nuxt/fonts or a CDN link):"
echo "       Fraunces · DM Sans · IBM Plex Mono · JetBrains Mono"
echo "     See registry/frontend-standards.md for the @nuxt/fonts config."
echo
echo "  c) Add the sub-brand theme class to <html> in app.vue / nuxt.config:"
echo "       .theme-numeros | .theme-clinico | .theme-deportivo | .theme-recepcion | .theme-clientes | .theme-ti | .theme-documentos | .theme-analitica"
echo "     (Default/neutral = no class — LCH Navy.)"
echo
echo "  d) Ensure package.json has the lint-check script. Add if missing:"
echo "       \"lint-check\": \"eslint . --max-warnings 0 && node scripts/check-no-scoped-pages.mjs && node scripts/check-no-raw-html.mjs && node scripts/check-no-hex-colors.mjs && node scripts/check-no-palette-colors.mjs && node scripts/check-token-drift.mjs && node scripts/check-token-usage.mjs && node scripts/check-orphan-vars.mjs && node scripts/check-registry-drift.mjs && node scripts/check-contrast.mjs && node scripts/check-font-allowlist.mjs && node scripts/check-fe-bloat.mjs && node scripts/check-view-verification.mjs && node scripts/check-same-origin-api.mjs\""
echo
echo "  e) Install ESLint + generate Nuxt types:"
echo "       pnpm add -D @nuxt/eslint"
echo "     Ensure nuxt prepare runs before lint (postinstall hook recommended):"
echo "       \"postinstall\": \"nuxt prepare\""
echo "     The eslint.config.mjs template imports from ./.nuxt/eslint.config.mjs"
echo "     which is generated by nuxt prepare."
echo
