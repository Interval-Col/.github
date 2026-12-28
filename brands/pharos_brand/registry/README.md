# Pháros design-system registry

The shared front-end foundation for the **Pháros product family** (`Pháros · Números`,
`Pháros · Laboratorio`, `Pháros · Pacientes`, `Pháros · Clientes`, `Pháros · Archivo`). This is the
**single source of truth** for tokens, the frontend conventions, and per-surface
design guidance; it is distributed to each app by **copy-in**, not as a runtime
package (RFC 0008 Q3).

> Strategy & meaning: [`../BACKBONE.md`](../BACKBONE.md). How Pháros looks/sounds/
> behaves: [`../BRAND.md`](../BRAND.md). Palette origin (tenant): `Interval-Col/brand-assets` → `hematologico/LCH-BRAND.md` (privado).
> The decision record this registry implements: `rfcs/0008-pharos-design-system.md`
> (the decision-walk + playground export are now its Appendix A / B).

---

## What's here

| Path | What it is |
|---|---|
| `tokens.css` | The token contract — shadcn-vue vars + accent-independent status palette + the 4-font system + the sub-brand accent themes (`.theme-*`: 5 LOCKED RFC 0008 + `.theme-ti` RFC 0004 rev. 2026-07-03) + `-bg` status tints + `.dark` theme. **Authoritative.** |
| `frontend-standards.md` | Nuxt 4 / Vue 3 / Tailwind v4 authoring conventions for any Pháros app (the former `instructions/nuxt-standards`, re-cut onto this contract). |
| `surfaces/*.md` | Per-surface design guidance (Finanzas/ERP, Laboratorio, Calidad, Reportes, Administración, Portal Pacientes) — the durable intent ported from the old `ds-lch-*` instructions, re-expressed on the shadcn token contract. |
| `scripts/check-no-scoped-pages.mjs` | CI gate: no `<style scoped>` in `app/pages/` + `app/layouts/`. No exceptions — migrate the file. |
| `scripts/check-no-raw-html.mjs` | CI gate: no raw HTML form primitives (`<button>`, `<input>`, `<select>`, `<table>`, `<textarea>`) in `app/pages/` + `app/layouts/`. Exceptions: `type="file"` inputs + reka-ui combobox. |
| `scripts/check-no-hex-colors.mjs` | CI gate: no hardcoded hex literals outside `app/assets/css/`. Escape hatch: `lint-allow-hex` comment or per-file ALLOWLIST. |
| `scripts/check-no-palette-colors.mjs` | CI gate: no raw Tailwind palette utilities (`text-green-600`, `bg-amber-100`, etc.) outside `app/components/ui/`. Escape hatch: `lint-allow-palette`. |
| `app/components/ViewVerification.vue` + `ViewVerificationMark.vue` + `app/lib/verification.ts` | La marca de **«vista en verificación»** (`PROT-SW-001`). Ver la sección propia abajo. |
| `app/components/ui/eventos/` + `app/lib/eventosApi.ts` | **Eventos de Pháros · Organización** (plan 2.4): `ReportarEvento` (botón + panel lateral), `EventoFormulario` y `EventosDeMiProceso`. Llama solo a `<apiBase>/eventos` del BFF de la app anfitriona; la orden de servicio sugerida no viaja sin confirmar. La spec y las rutas que el BFF debe exponer están en [`app/components/ui/eventos/README.md`](app/components/ui/eventos/README.md). |
| `app/components/ui/pqr/` + `app/lib/pqrApi.ts` | **«Registrar una PQR»** (plan PQR, 4.1): `RegistrarPqr` (botón + panel lateral) y `PqrFormulario`. Llama solo a `<apiBase>/pqr` del BFF de la app; el aviso de datos va antes del contacto, y sin autorización no viaja contacto. Spec y rutas del BFF: [`app/components/ui/pqr/README.md`](app/components/ui/pqr/README.md). |
| `app/components/ui/acciones-globales/` | **Las acciones globales del sidebar**: `AccionesGlobales` pone «Reportar un evento» y «Registrar una PQR» en el pie del sidebar, igual en todas las apps. La app lo monta una vez y le pasa sus banderas; un cambio de lugar se hace aquí y llega con la sincronización. Ver [`app/components/ui/acciones-globales/README.md`](app/components/ui/acciones-globales/README.md). |
| `app/components/ui/mapa-base/` + `app/lib/mapa.ts` | **MapaBase**, el único renderizador de mapas (RFC 0043 R1): MapLibre 6 por npm, nada de terceros, coropletas/calor/puntos desde tokens y la tabla R4 siempre presente. Ver [`mapa-base.md`](mapa-base.md). |
| `app/spa-loading-template.html` | El **splash de carga** de toda app `ssr:false`: Nuxt 4 lo pinta en el HTML antes de que cargue cualquier JS y lo quita solo cuando la app está lista. El logo real (proporciones de `AppLogo` navbar) con la luz piloto como **faro**: un cono de luz que gira en 3D y destella cuando te enfrenta, y abajo el mar de `SystemOcean` con su barquito. Trae un **vigilante**: si a los 10 s la app no llegó, lo dice y ofrece «Reintentar». Autocontenido (tokens de marca + colores de sistema, sin hex), así que no depende de las clases `.dark` / `.theme-*`. Ajustable por variables `--ps-*` (vuelta, profundidad, suavidad, colores; `data-sea="off"` quita el mar). Se adopta con `sync-pharos-registry.sh --add spa-loading-template.html`; a partir de ahí viaja **verbatim**. |
| `app/components/ui/{buscador,list-filter,date-range}/` + `multi-select/MultiSelectBuscable.vue` + `app/composables/{useBuscador,useSearchText,useDebouncedQuery,useDocumentTypes,useIdlePrivacy,useRevelado}.ts` + `app/lib/busqueda/` | **El estándar de búsqueda** (épico design-studio#124): filtrar lo que ves ≠ buscar en el servidor, un solo submit, error ≠ sin resultados, identificadores sólo en el cuerpo de un POST. Ver [`surfaces/busqueda.md`](surfaces/busqueda.md). |
| `app/verification.manifest.ts` | **Semilla del manifiesto por app** — lleva `pharos-registry:keep`, así que aterriza una vez y después es de la app. |
| `scripts/check-view-verification.mjs` | CI gate: manifiesto y pantalla no pueden separarse. 8 chequeos; el 6 (caducidad) rompe el build. |
| `app/components/ui/data-table/` + `ui/skeleton/` + `app/composables/useTablaEnUrl.ts` + `app/lib/tablaEnUrl.ts` | **El DataTable de Pháros** (el de Números, mejorado en Pháros · Organización, pharos-documentacion#537): orden con el teclado y `aria-sort`, columnas que se agrupan y se redimensionan, y **el orden y los filtros en la URL** con `useTablaEnUrl(espec, ordenPorDefecto)`: la `EspecTabla` declara qué llaves y qué valores puede llevar la URL, y `sanear` borra lo no declarado al montar. En la URL van **solo códigos y estados, nunca nombres ni datos de pacientes**. Si la lista tiene un orden por defecto con sentido (plazo, urgencia, espera), la página ofrece «Volver al orden por …»; una lista que cambia mientras se mira no se ordena por lo que cambia. 🔴 **Pháros no exporta a Excel ni a archivos planos** (German, 2026-12-27): ninguna tabla trae botón de exportar. El estándar completo, en design-studio `docs/tablas/estandar-de-tablas.md` (design-studio#164). Se adopta con `sync-pharos-registry.sh --add`. |
| `scripts/check-token-drift.mjs` | CI gate (Layer-D): synced `pharos-tokens.css` matches the registry SHA256 — catches stale copy-ins. |
| `scripts/check-token-usage.mjs` | CI gate: every color utility resolves to a **defined** `--color-*` token. An undefined token emits no CSS, so the element renders with no color and nothing fails. **Two rules:** (1) a typo inside a family we own — `bg-status-danger` when the token is `status-error`; (2) a name that is neither ours nor Tailwind's — catches a family renamed out of existence, which rule 1 structurally cannot see (`bg-error-fill`, measured in lab-qc). Rule 2 keeps a small `TW_KEYWORDS` allowlist; an unfamiliar-but-valid utility value fails loudly and costs one line. Escape hatch: `lint-allow-token`. |
| `scripts/check-contrast.mjs` | CI gate (Layer-D): WCAG AA on token pairs; warns on the locked light pastels (Recepción/Clientes). |
| `scripts/check-font-allowlist.mjs` | CI gate (Layer-D): only the 4 sanctioned font families (Fraunces, DM Sans, IBM Plex Mono, JetBrains Mono) are referenced. |
| `scripts/check-same-origin-api.mjs` | CI gate (RFC 0013): el navegador habla sólo con su propio backend, en el mismo origen. Falla si la base del API (`apiBase`, `apiBaseUrl`, `apiUrl`, `apiBaseURL` o las que declares) cae por defecto en una URL absoluta o de protocolo relativo, si la base sale de `process.env` sin coercionar, o si el código de `app/` llama a una URL `http(s)://` absoluta. La superficie de SSO (RFC 0002) está exceptuada. Se adopta en tu `lint-check` — ver **Same-origin** abajo. |
| `eslint.config.mjs` | ESLint template (`withNuxt(...)` wrapper + Pháros overrides). Requires `@nuxt/eslint` + `nuxt prepare`. Copied verbatim by the sync; **overwritten on each sync run**. |
| `.github/workflows/pharos-lint-check.yml` | Standalone GitHub Actions workflow (`pnpm lint-check`). Dedicated file so the sync can overwrite it without touching the app's main `ci.yml`. |
| `pre-commit.snippet.yaml` | Reference block to **merge** into an app's existing `.pre-commit-config.yaml` (never replaces it — org policy hooks live there). |
| `../../../scripts/sync-pharos-registry.sh` | The copy-in sync script — distributes tokens, gate scripts, ESLint template, and the lint-check workflow into a consuming app. |

## How an app consumes it (copy-in)

1. Run the sync script from the consuming app, or copy `tokens.css` into the app's
   `app/assets/css/` and `@import` it from `main.css`.
2. Load the four fonts (Fraunces + DM Sans + IBM Plex Mono + JetBrains Mono) — see `frontend-standards.md`.
3. Theme by sub-brand: add the app's `.theme-*` class to `<html>` (or copy its
   accent block). A theme overrides **only** the accent slots (`--primary`, `--ring`,
   `--sidebar-primary` + their foregrounds); everything else (status palette, neutrals,
   mark constants, radius) is inherited unchanged.
4. Toggle light/dark with the shadcn **`.dark` class** on the root element.
5. Pick the **beacon register** — see below. An app that skips this step keeps the
   topbar dot+label; it never ends up with no beacon.

## The beacon register (`data-beacon`)

The system-health beacon has six presentations, and **the app picks one — the state never
does** (spec `family.md` § *Beacon de estado · presentación*; family default = **`bar`**).
Colour always comes from the accent-independent status palette, never the brand accent.

| Register | Where it renders | Reads as |
|---|---|---|
| `dot` | topbar | just the light |
| `dot-label` | topbar | light + «En orden» — **the fallback**, and what the shell shipped before |
| `pill` | topbar | the whole chip tinted with the status token |
| `bar` | **canvas** | a column of light standing in the bottom-right corner — no words |
| `rail` | **canvas** | a lit hairline along the bottom edge of the content — no words |
| `none` | — | only the logo's pilot light (the state is still announced to screen readers) |

Wiring, in the consuming app:

1. `nuxt.config.ts` → `runtimeConfig.public.beaconMode: 'bar'`. Declaring the key is what
   lets `NUXT_PUBLIC_BEACON_MODE` override it **per environment, with no rebuild**.
2. Copy in `app/plugins/beacon-mode.client.ts` — it mirrors the choice onto `<html data-beacon>`
   so the DOM tells the truth about which register is live (QA, CSS, support).
3. **Mount the beacon TWICE in `app/layouts/default.vue`** — `place="topbar"` in the topbar
   cluster, and `place="canvas"` inside a `relative` wrapper around `<main>`.

Every rendered beacon root carries `data-pg-beacon` (the live register) and `data-pg-place`,
joining the shell's `data-pg-*` contract — so a contract test can assert *which* register is
live, not merely that *some* beacon exists.

⚠️ **Step 3 is the one that bites.** `layouts/default.vue` is app-owned **scaffold**: the sync
script and the re-sync bot never touch it. So an app can be handed a canvas register (`bar`,
`rail`) with no canvas mount to render it into — which would mean *no beacon at all*.
`SystemBeacon` detects that and falls back to `dot-label`, so the failure is visible-but-benign
rather than silent. Adopt the layout mount by hand; do not assume the bot did it.

## Vista en verificación (`PROT-SW-001`)

Cara de pantalla de un estado que el sistema documental del laboratorio **ya define**:
`PROT-SW-001` §6 dice que una funcionalidad no liberada «puede estar **desplegada y en uso
en paralelo**, pero **no** se retira su predecesora». Sin la marca, esa vista se ve idéntica
a una liberada.

**Reparto de responsabilidades — la frontera es deliberada:**

| Qué | Dónde vive | Quién lo decide |
|---|---|---|
| Vocabulario, estados, reglas, cómo se ve | Registry (`app/lib/verification.ts` + tokens) | Sistema de diseño (spec `family.md`) |
| Qué vista, en qué estado, quién responde | App (`app/verification.manifest.ts`) | **Calidad + Dirección Médica** |

Un archivo del registry que cargara el manifiesto estaría diciendo que el sistema de diseño
decide quién responde por una vista clínica. Por eso el manifiesto lleva `pharos-registry:keep`:
el sync lo copia una vez, con su plantilla comentada, y **nunca lo vuelve a tocar**.

Wiring, en la app que consume:

1. `scripts/sync-pharos-registry.sh --add app/components/ViewVerification.vue …` — el
   vocabulario y la semilla del manifiesto **vienen solos** (son companions declarados).
2. Declara las vistas en `app/verification.manifest.ts`.
3. Envuelve cada vista declarada, en su página:
   ```vue
   <ViewVerification :v="verificationFor(route.path)">…</ViewVerification>
   ```
4. **Monta `ViewVerificationMark` en `app/layouts/default.vue`** (nav + breadcrumb).
5. Agrega `node scripts/check-view-verification.mjs` al `lint-check` del `package.json`.

⚠️ **El paso 4 es el que muerde**, por la misma razón que el paso 3 del beacon: el layout es
scaffold propio de la app y el sync nunca lo toca. La diferencia es que acá **el gate lo
atrapa** (chequeo 8): con vistas marcadas y sin el chip montado, habría banda dentro de la
vista pero ningún aviso *antes* de entrar, y CI falla. El envoltorio se libra solo porque
busca su lienzo (`[data-pg-content]`) y se pinta él mismo.

Tres propiedades que no son negociables, y por qué:

- **El color es un token propio (`--verify-*`), no `--status-*`.** Una vista de laboratorio ya
  está llena de ámbar y teal clínicos; reusar la paleta de estado haría que la misma tinta
  dijera dos cosas en un solo viewport — y `--status-warning` ↔ `--status-success` están
  medidos a ΔE 12,8, bajo el piso de 15. Es estado del *software*, no del *dato*. Excepción
  única: **`no-conforme` va siempre en `--status-error`**, porque ahí el mensaje es «pare».
- **`liberada` no dibuja nada.** La ausencia de la marca ES el estado liberado. Un sello verde
  de «verificado» es una atestación que envejece: nadie la quita cuando deja de ser cierta.
- **`revisarAntes` es obligatoria y vencida rompe el build.** Una marca sin caducidad se vuelve
  mobiliario, y entonces la gente deja de leerla — peor que no tenerla.

Las superficies de cara al paciente **nunca** llevan la marca (decidido 2026-08-13): una vista
que no está lista para el paciente sencillamente no se despliega al portal. Aplica también a la
salida impresa/PDF.

## Decided vs open

**Decided (RFC 0008, finalized 2026-06-17) — stable contract:**
- shadcn-vue token base + **one** accent-independent status palette (`--status-{success,warning,error,info}` + `-bg`).
- **Four fonts** (Q5 re-decided 2026-06-17): Fraunces (display/wordmark) · **DM Sans** (UI/body, replaces Inter) · IBM Plex Mono (labels/mono) · **JetBrains Mono** (data figures, `tabular-nums`).
- `.dark` class theming; `cobol` theme dropped; light+dark only.
- **Sub-brand names + glyphs + accents — LOCKED Q1/Q6 2026-06-17** (+ `.theme-ti`,
  RFC 0004 rev. 2026-07-03): the accents live as `.theme-*` classes in `tokens.css`;
  an app adds its class to `<html>`.

| Sub-brand | App | Theme class | Accent light / dark |
|---|---|---|---|
| **Números** | finance-lch (ERP/finance) | `.theme-numeros` | `#7A5D00` / `#E6C34D` (ámbar — navy superseded, Q6) |
| **Laboratorio** | pharos-lis (lab-qc) | `.theme-clinico` | `#1B6B5A` / `#4CD1B0` (teal profundo) |
| **Movimiento** | biuman-lis | `.theme-deportivo` | `#004F70` / `#16749C` (azul) |
| **Pacientes** | admission-patient | `.theme-recepcion` | `#ff3d63` / `#ff6b85` (rosa funcional — pastel `#FFE0E6` solo como `--brand-wash`) |
| **Clientes** | commercial-lch | `.theme-clientes` | `#e37600` / `#f59e3c` (ámbar funcional — pastel `#FFB86B` solo como `--brand-wash`) |
| **Tecnología** (provisional, RFC 0004 rev. 2026-07-03) | pharos-ti (TI · plataforma) | `.theme-ti` | `#002A52` / `#7FB0E6` (navy profundo) |
| **Documentos** (aprobado 2026-10-28, design-studio#100) | pharos-documentacion (control documental) | `.theme-documentos` | `#5B3F8C` / `#B79CE8` (violeta) |
| **Analítica** (elegido 2026-11-02, RFC 0042) | pharos-analitica (inteligencia de negocio) | `.theme-analitica` | `#3F5212` / `#B5CF6B` (oliva) |

  Default/neutral (no class) = LCH Navy `#003A70` (the family-neutral / Archivo).

- **Shell character — LOCKED 2026-06-17**: Faro + Instrumento — shadcn `Sidebar collapsible="icon"` + live pilot-light health beacon + ⌘K + breadcrumb-topbar (no page H1), desktop-first.
- Charts: `@unovis` + numbered `--chart-1..5` (migration folded into `plans/pharos-fe-spec-rollout.md` → §Charts → @unovis, `.github`#43).

**Open (still to build):**
- The only remaining OPEN item is the **broader curated component library** beyond
  shell/lockup/beacon — built in `design-studio` — see `plans/brand-playground-build-plan.md`.

## Tenancy

LCH and Biuman are **tenants**, not parents. A tenant never prefixes an app name
(`Pháros · Números`, never "LCH Pháros"). The maker is **Interval · The Human Tech Co.**,
credited only in the footer/app-shell chrome (BRAND.md §10). The palette this
contract draws from is the LCH colour set (`Interval-Col/brand-assets` → `hematologico/LCH-BRAND.md` (privado)).


## Same-origin (`check-same-origin-api.mjs`, RFC 0013)

El sync copia el portón con los demás `check-*.mjs`, pero **no corre solo**: cada app lo encadena
en su `lint-check` (en `package.json`, desde la carpeta que contiene `app/` y `nuxt.config.ts`):

```json
"lint-check": "eslint . --max-warnings 0 && … && node scripts/check-same-origin-api.mjs"
```

En un monorepo con varias apps Nuxt se corre una vez por app. Cierra por el lado seguro: si no
puede ver un valor, falla y pide una excepción revisada.

**Qué revisa**

1. `nuxt.config`, sólo dentro de `runtimeConfig.public` (el salto del servidor, privado, sí es
   absoluto). Vigila toda clave que termine en `Url`/`URL`/`Base`/`BaseUrl`, las `apiKeys`
   configuradas y, por valor, cualquier clave pública con una URL absoluta (también en objetos
   anidados). Lee la expresión completa y las constantes que use: falla con un literal absoluto o
   con `process.env`/`import.meta.env` que no pase por un coercionador (`resolveClientApiBase`,
   `deriveApiBase`, o los de `coercers`).
2. `app/`: falla todo literal `http(s)://`, `ws(s)://` o `//host` fuera de comentarios. Se excluyen
   `*.spec.*`/`*.test.*`, la **navegación** (ver abajo), el código generado (`app/lib/api/generated/`), `www.w3.org` y la
   superficie de SSO (RFC 0002: host conocido + prefijo de ruta, por URL parseada).
3. El despliegue: el valor de `NUXT_PUBLIC_<CLAVE>` en `docker-compose*.yml`,
   `.github/workflows/*.yml`, `Dockerfile*` y `.env.production` (de `.env.example` sólo cuentan los
   nombres; nunca se leen `.env` reales). Un literal absoluto falla siempre. Un valor que viene de
   una variable no se puede ver y falla, salvo que su defecto visible sea relativo
   (`${X:-/app/api}`) o la clave esté en `externalKeys`.

**Configuración opcional** — `.same-origin.json` junto a `nuxt.config.ts`; es un archivo revisado:
va en el PR de la app y lo ve su CODEOWNERS.

```json
{
  "apiKeys": ["backendApi"],
  "coercers": ["miCoercionador"],
  "deployFiles": ["docker-compose.deploy.yml", ".github/workflows/ci-cd.yml"],
  "externalKeys": [{ "key": "webSocketUrl", "reason": "motivo revisado, al menos 15 caracteres" }],
  "allow": [{ "file": "app/lib/ejemplo.ts", "match": "https://cdn.example/estatico.json",
              "reason": "archivo estático público, sin datos de la persona" }]
}
```

- `allow`: una entrada por URL; `match` es una URL absoluta con host y se compara por host + prefijo de ruta (en el límite de un segmento), no por texto.
- `${X:-/ruta}` **confía en el defecto visible**: el portón no ve el valor que el entorno ponga en `X`. Una URL absoluta visible (esquema o `//` al inicio, o `://` tras una variable) falla siempre, sea cual sea la clave y haya o no `externalKeys`.
- **Navegación vs llamadas** (decisión de German, 2026-12-13: «los enlaces de navegación no cuentan, sólo las llamadas»). En la plantilla de un `.vue` no se marcan el `href` estático de `<a>` ni el `href`/`to` estático de `NuxtLink`/`RouterLink` (tampoco `:href="'https://…'"` con un literal simple). Siguen marcados `src`, `action` y `srcset` (scripts, iframes, formularios, imágenes), un `:href` calculado que contenga una URL, y todo literal absoluto dentro de `<script>` o de un `.ts` (llamadas, constantes, `baseURL`).
- `linkFiles` (`{ "file", "reason" }`): para un `.ts` que es una **lista de enlaces** (p. ej. referencias bibliográficas). Sus URLs se aceptan como datos, pero si el archivo usa `$fetch`, `fetch`, `useFetch`, `useLazyFetch`, `useAsyncData`, `WebSocket`, `EventSource`, `axios`, `ofetch`, `sendBeacon` o `XMLHttpRequest`, el archivo falla entero. Una entrada que ya no exime nada (el archivo no existe o ya no tiene URLs) falla.
- `externalKeys` sólo exime «el valor viene de una variable», nunca un literal absoluto visible.
- `publicUrls` (`{ "key", "value", "reason" }`): una clave pública (o su `NUXT_PUBLIC_*` en el despliegue) con un valor absoluto **visible que no es una llamada** —p. ej. la URL canónica del sitio para metadatos—. Se compara clave exacta + valor exacto: si cambia cualquiera, vuelve a fallar. Una entrada que ya no exime nada falla.
- Guardas: una cadena que termina en `://`/`//` no se marca cuando es argumento de `startsWith`/`endsWith`/`includes`/`indexOf`/`replace`/`slice`/`split` o operando de `===`/`!==`; concatenarla para armar una URL sigue fallando.
- Exención incorporada: `app/lib/mapa.ts` (registry) arma `` `pmtiles://${o.url}` `` (protocolo de MapLibre sobre una URL same-origin); la plantilla exacta, sólo en ese archivo, viaja con la sincronización y no pide `allow` en la app.
- `deployFiles` (monorepo): limita los archivos de despliegue revisados a los de esa app.
- Toda excepción que ya no se use **falla**, para que las listas no se pudran.
- Sin `.git` sobre la app, pasa `--repo-root=<dir>`; si no, el portón avisa y sólo mira la carpeta.
- `public:` debe ser un literal (o una constante que lo sea) y una clave vigilada sólo admite literales, constantes resueltas y coercionadores; todo `process.env` debe ir dentro de uno. Un `deployFiles` que no coincide con ningún archivo falla.
- `--solo-codigo=<dir>` revisa sólo el código de esa carpeta (lo usa el CI del registry sobre `app/`).
- Pruebas: `node --test scripts/test_same_origin_gate.mjs`.
