# Pháros · acciones globales del sidebar (plan PQR, 4.1)

El bloque que va en el **pie del sidebar de toda app Pháros**, encima del bloque de la persona, con
las acciones que están en todas las apps: **«Reportar un evento»** y **«Registrar una PQR»**.

**Por qué es un componente y no una línea en cada app:** si cada app pone sus botones a mano, el lugar,
el orden y el aspecto se deciden cinco veces, y mover uno cuesta cinco PR que se separan entre sí.
Aquí se definen **una vez**: qué acciones hay, en qué orden, cómo se ven con el sidebar expandido y
colapsado, y cómo se pasa de una PQR a un evento. Una app lo monta **una sola vez**; desde entonces,
cualquier cambio de este bloque le llega con su próxima sincronización del registry, sin tocar su
código.

> Una acción nueva para todas las apps se agrega **aquí** (con su bandera), no en cada app.

## Qué trae

| Entrada | Ruta | Qué es |
|---|---|---|
| `AccionesGlobales` | `app/components/ui/acciones-globales/AccionesGlobales.vue` | el bloque |
| barrel | `app/components/ui/acciones-globales/index.ts` | lo exporta |

Monta [`ReportarEvento`](../eventos/README.md) y [`RegistrarPqr`](../pqr/README.md). La sincronización
trae su árbol completo (eventos, PQR, `lib/eventosApi.ts`, `lib/pqrApi.ts`, `ui/button`, `ui/sheet`,
`ui/sidebar/utils.ts`, `lib/utils.ts` y el `<Icon>` único: `ui/icon` con `assets/css/pharos-icons.css`):
está declarado en `sync-pharos-registry.sh`. Los dos íconos (`reportarEvento`, `registrarPqr`) están en la
lista curada de `ui/icon/icons.ts` y en el safelist de `pharos-icons.css`.

**Prerrequisito, una vez por app:** el `<Icon>` necesita `@iconify-json/lucide`,
`@iconify-json/material-symbols` y `@iconify/tailwind`, y la línea `@import "./pharos-icons.css";` en el
`main.css` de la app. Una app que ya usa `<Icon>` no hace nada; una que no, lo agrega al adoptar el
bloque, o los íconos salen en blanco.

## Qué decide la app (y nada más)

| Prop | Tipo | Obligatoria | Notas |
|---|---|---|---|
| `apiBase` | `string` | sí | la ruta del BFF de la app, relativa al origen (`/<app>/api`) |
| `app` | `string` | sí | nombre de la app, tal como se lee |
| `pantalla` | `string` | sí | la pantalla actual, como identificador |
| `marca` | `'lch' \| 'biuman'` | sí | la marca de la app; nunca la elige la persona |
| `eventos` | `boolean` | no (apagado) | «Reportar un evento» disponible: el interruptor de la app encendido y Organización configurada (`GET <apiBase>/eventos/disponible` responde `200` con `{ "disponible": true }`) |
| `pqr` | `boolean` | no (apagado) | «Registrar una PQR» disponible: el interruptor de la app encendido (`GET <apiBase>/pqr/disponible` responde `200` con `{ "disponible": true }`) |
| `procesos` | `{ codigo, nombre }[]` | no | el mapa de procesos. Un evento lo necesita: **sin procesos, «Reportar un evento» no aparece** |
| `tiposEvento` | `TipoEvento[] \| null` | no | los tipos de evento que Organización acepta en este ambiente (`GET <apiBase>/eventos/tipos` → `tipos`). Sin lista, los de la v1 |
| `sedeInicial` | `Sede \| null` | no | la sede de la sesión |
| `ordenSugerida` | `string \| null` | no | la orden abierta en la pantalla; en los dos formularios es una **sugerencia** que solo viaja si quien registra la confirma |
| `headers` | `() => Record<string,string>` | no | encabezados extra (CSRF). Nunca el secreto de servicio |
| `compacto` | `boolean` | no | fuerza el modo ícono. Si no se pasa, el bloque **sigue al sidebar**: colapsado → íconos con su nombre en `title` y `aria-label` |

Emite `reportado`, `registrada` y `error` (los de cada acción, tal cual).

**Las dos banderas son de la app** y fallan cerrado: lo que no sea un `true` deja la acción oculta.
Si ninguna acción está disponible, el bloque no pinta nada. Para no escribir el sondeo a mano,
`lib/pqrApi.ts` trae `sondearAcciones({ apiBase, headers })`, que pregunta a las tres rutas del BFF y
devuelve `{ eventos, pqr, procesos }`. Falla cerrado: una acción está encendida solo si su ruta
responde un objeto JSON `{ "disponible": true }`; una redirección, un HTML con `200`, un `false` o la
llave ausente la dejan apagada, y el mapa de procesos tiene que ser un arreglo JSON.

**Lo que el bloque decide por todas las apps:**

- El orden: primero «Reportar un evento», después «Registrar una PQR».
- Expandido: botones a todo el ancho; colapsado: íconos centrados.
- Cuando la app ofrece la PQR, el formulario de eventos **ya no ofrece «Queja»**: lo de fuera del
  laboratorio va como PQR. Y el formulario de PQR, si la app ofrece eventos, trae «Ir a reportar un
  evento», que cierra la PQR y abre el reporte.

## Montaje

Una vez, en el pie del sidebar de la app (el `SidebarFooter`), **encima** del bloque de la persona:

```vue
<script setup lang="ts">
import { AccionesGlobales } from '~/components/ui/acciones-globales'
import { sondearAcciones } from '~/lib/pqrApi'

const apiBase = '/mi-app/api'
const acciones = ref({ eventos: false, pqr: false, procesos: [] })
onMounted(async () => { acciones.value = await sondearAcciones({ apiBase, headers: encabezados }) })
</script>

<template>
  <SidebarFooter>
    <AccionesGlobales
      v-if="sesionIniciada"
      :api-base="apiBase"
      app="Pháros Ejemplo"
      :pantalla="pantallaActual"
      marca="lch"
      :eventos="acciones.eventos"
      :pqr="acciones.pqr"
      :procesos="acciones.procesos"
      :headers="encabezados"
    />
    <SidebarUser … />
  </SidebarFooter>
</template>
```

Adopción: `scripts/sync-pharos-registry.sh --add components/ui/acciones-globales/AccionesGlobales.vue`
(trae su árbol). La plantilla del layout del registry (`layouts/default.vue`) ya trae el lugar: el slot
`acciones` del pie del sidebar. Ojo: el layout es andamiaje de la app y la sincronización no lo toca,
así que en una app que ya existe el montaje se hace a mano, **una sola vez**.

**Al adoptarlo, la app borra su montaje propio** (p. ej. un componente local que montaba
`ReportarEvento` en el pie del sidebar): dos montajes pintarían el botón dos veces. Las rutas del BFF
no cambian; la app solo agrega las de PQR (`ui/pqr/README.md`).
