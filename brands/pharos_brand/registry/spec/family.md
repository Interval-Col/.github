<!-- spec-version: 6829b245 · generado 2026-08-13 desde el playground (NO editar a mano; regenerar) -->

# Pháros — especificación de familia (shell + tokens)

> Fuente: design-studio playground. Cada app COPIA el registry (`registry`) y fija 5 perillas: { clase `theme-*`, glyph, subLabel, navegación, slot user }. Implementar contra los anclajes `registry/…` indicados.

## Tipografía (4 familias)
- **Display** Fraunces (Pháros) · **UI** DM Sans · **Mono/etiquetas** IBM Plex Mono (Pháros default) · **Datos** JetBrains Mono (datos · RFC 0008 Q5) (tabular-nums). → `registry/tokens.css` (@theme --font-*). Datos ≠ etiquetas.

## Tema
- Claro + oscuro vía clase `.dark`; sin cobol, sin [data-theme]. → `registry/tokens.css`.

## Shell — "Faro + Instrumento"
- Estructura **Beacon rail + ⌘K · faro ★** (riel-faro + ⌘K) · radio **Definido** · densidad **Media** (Amplia 2.5rem / Media 1.5rem / Compacta .875rem). → riel `registry/app/assets/css/pharos-components.css ([data-pg-sidebar] [data-active="true"])`; densidad `registry/app/layouts/default.vue (density prop) + pharos-components.css ([data-pg-content][data-density])`; ⌘K `registry/app/navigation/menu.ts (contract) + app/components/CommandPalette.vue`. Breadcrumb-como-título (sin `<h1>`).
- **Riel-faro · item activo** beam acento — barra de 3px en `var(--primary)` + halo (`color-mix` 70%) con barrido al cambiar de ruta; **la hoja activa Y su grupo padre** llevan el beam + fondo `var(--primary)`/16%. Requiere `[data-active="true"]` (hoja vía SidebarMenuSubButton; grupo padre vía `is-active` cuando la ruta vive en él). → `registry/app/assets/css/pharos-components.css ([data-pg-sidebar] [data-active="true"])`.
- **Faro (pilot light)** #E4002B (constante de marca `#E4002B`); halo al latir; ritmo ligado a `<html data-status>`. → `registry/app/components/SystemBeacon.vue (place="topbar" + place="canvas", both mounted in layouts/default.vue) + app/plugins/beacon-mode.client.ts (publishes data-beacon) + app/plugins/health-beacon.client.ts (publishes data-status); pilot in AppLogo.vue + pharos-components.css (.pharos-pilot)`.
- **Beacon de estado · presentación** Barra (esquina) — la app escoge el registro, no el estado: `<html data-beacon>` selecciona entre punto/etiqueta/píldora en el topbar, barra o riel de luz sobre el lienzo (sin texto, solo color), o ninguno (queda la luz piloto del logo). El color sale SIEMPRE de la paleta de estado, nunca del acento; todo pulso respeta `prefers-reduced-motion` y el estado va también en `title` + `aria-live` (el color nunca es el único canal). → `registry/app/components/SystemBeacon.vue (place="topbar" + place="canvas", both mounted in layouts/default.vue) + app/plugins/beacon-mode.client.ts (publishes data-beacon) + app/plugins/health-beacon.client.ts (publishes data-status); pilot in AppLogo.vue + pharos-components.css (.pharos-pilot)`.
- **Oleaje** sí — altura Medio, tinte Acento, espuma sí, barco sí; estado de mar sigue al faro. → `registry/app/components/SystemOcean.vue + app/assets/css/pharos-components.css (.pharos-ocean)`.
- **Lockup** marca = Solo logo; sub-nombre con acento: no; sublabel: descriptor completo; eco en breadcrumb: sí; glyph náutico en acento (`text-primary` → `--primary`), nunca el wordmark. → `registry/app/layouts/default.vue (SidebarHeader) + app/components/AppLogo.vue`, `registry/app/layouts/default.vue (crumbs)`.
- **Usuario / sesión** Sidebar · abajo en banda propia (no recortada por el oleaje) (avatar + punto de estado independiente del acento + nombre/rol + popover). → `registry/app/components/SidebarUser.vue (via the layout #user slot)`.
- **Maker ribbon** "Interval · Tecnología Humana" — monocromo, requerido (BRAND.md §10). → `registry/app/components/MakerCredit.vue`.
- **Notificaciones** campana en el topbar (arriba-derecha); conteo en badge `--status-error` (independiente del acento) + popover de items con punto de estado; props-in / eventos-out (vacío → "Sin notificaciones"). → `registry/app/components/SystemNotifications.vue (via the layout #notifications slot)`.
- **Textura "Instrumento"** regla de marcas (tick-ruler, `repeating-linear-gradient`, opacidad .35) en el borde inferior del topbar + filete de marcas bajo cabeceras de tarjeta; decorativa (`pointer-events:none`), no altera la tipografía Sobrio. → `registry/app/assets/css/pharos-components.css ([data-pg-topbar]::after + [data-slot=card-header]::after)`.
- **Pestaña de navegador** favicon = marca Pháros (`/favicon.svg`, SVG); título `titleTemplate` = "Pháros — «nombre de sub-marca»" (p. ej. "Pháros — Laboratorio"). → `app nuxt.config (app.head: title/titleTemplate + link rel=icon) + public/favicon.svg`.

## Vista en verificación (PROT-SW-001)
Cara de pantalla del estado que `PROT-SW-001` §6 describe: una vista puede estar **desplegada y en uso en paralelo** sin estar liberada, y mientras tanto **no se retira su predecesora**. El vocabulario sale del protocolo, no del diseño.
- **Registro de color** Token propio — tokens `--verify-*` propios, deliberadamente FUERA de `--status-*`. La app escoge el registro; el estado no. → `registry/app/components/ViewVerification.vue (envoltorio: banda + lavado) + ViewVerificationMark.vue (punto de nav / píldora de breadcrumb) + tokens.css (--verify-*); el manifiesto por app vive FUERA del set sincronizado, en app/verification.manifest.ts`.
- **Segundo canal obligatorio** franja diagonal sí. El color nunca es el único canal (misma regla que el beacon).
- **`no-conforme` rompe el registro** y va SIEMPRE en `--status-error`, con cualquier registro escogido: «no la uses como fuente para decisiones clínicas» es alarma clínica, no nota meta. Los otros dos estados que dibujan (`en-verificacion`, `no-conforme-acotado`) sí siguen el registro.
- **`liberada` no dibuja nada.** La ausencia de la marca ES el estado liberado; un sello verde de «verificado» es una atestación que envejece. Solo se dibuja lo que restringe a quien usa la vista.
- **Banda** densidad Completa, fija arriba del lienzo, **plegable pero nunca descartable** — plegada conserva titular + responsable. **Lavado del lienzo** sí — el componente lo iza a `[data-pg-content]` él mismo, así que ninguna app edita su `layouts/default.vue`.
- **Responsable nominal** nombre + cargo, **nunca un identificador técnico** (`SOP-000` §4). `no-conforme-acotado` exige además el texto de la restricción operativa (`PROT-SW-001` §6.1).
- **Montaje** un solo envoltorio por vista; el chip de nav/breadcrumb sí requiere montarse en `layouts/default.vue` (scaffold propio de la app, que el sync nunca toca). **Cero datos de paciente** en el manifiesto (`PROT-SW-001` §8).
- **Superficies de paciente NO llevan la marca** (decidido 2026-08-13): una vista que no está lista para el paciente no se despliega al portal. Aplica también a la salida impresa/PDF.

## Paleta de estado (independiente del acento, RFC 0008 Q4)
- `--status-{success,warning,error,info}` + `-bg`; nunca el acento de sub-marca. → `registry/tokens.css (--status-* + -bg)`.

## Gráficas
- @unovis + `--chart-1..5` fijos de marca. → `registry/tokens.css (--chart-1..5) + @unovis`.
