# Pháros · eventos — reporte y panel del proceso (plan Pháros · Organización, 2.4)

El componente compartido para **reportar un evento** (no conformidad, queja u oportunidad de
mejora) desde cualquier app Pháros, y el panel **«Eventos de mi proceso»** donde trabaja el equipo
del proceso. Una sola definición para que no haya una copia por app (mismo argumento que
`PharosHelpChat`, RFC 0017). Este README **es su especificación**.

> Es el **widget**. El **servidor** de los eventos es «Pháros · Organización»; la app anfitriona no
> habla con él directo: lo hace su propio backend (BFF). RFC 0013 / RFC 0017.

## Qué trae (se sincroniza verbatim)

| Entrada | Ruta | Qué es |
|---|---|---|
| `ReportarEvento` | `app/components/ui/eventos/ReportarEvento.vue` | el **botón** («Reportar un evento») y el panel lateral que lo abre; lleva el formulario |
| `EventoFormulario` | `app/components/ui/eventos/EventoFormulario.vue` | el **formulario**, suelto, para montarlo en una página propia (Organización) |
| `EventosDeMiProceso` | `app/components/ui/eventos/EventosDeMiProceso.vue` | el **panel** del equipo del proceso: lista con estado y plazo |
| tipos y textos | `app/components/ui/eventos/types.ts` | enums, etiquetas, mensajes de error (todo en «tú») |
| barrel | `app/components/ui/eventos/index.ts` | exporta lo anterior |
| cliente | `app/lib/eventosApi.ts` | `crearEventosApi({ apiBase, headers?, fetch? })`: las tres llamadas, con la base validada |

**Dependencias por app:** usa `ui/button`, `ui/badge`, `ui/sheet`, `lib/utils` y el `<Icon>` único
(`ui/icon` + `assets/css/pharos-icons.css`, RFC 0008), con compañeros declarados en
`sync-pharos-registry.sh`. El ícono por omisión de `ReportarEvento` va por `<Icon>`: una app que todavía
no usa `<Icon>` instala `@iconify-json/lucide`, `@iconify-json/material-symbols` y `@iconify/tailwind` e
importa `pharos-icons.css` en su `main.css` (ver `ui/icon`); sin eso el ícono sale en blanco. Solo
contrato de tokens: sin hex, sin paleta cruda.

## Props que pasa la app anfitriona

| Prop | Tipo | Obligatoria | Notas |
|---|---|---|---|
| `apiBase` | `string` | sí | ruta **relativa al origen** de la propia app, `/<app>/api`; el componente añade `/eventos`. Se rechaza lo que no sea una ruta relativa (esquema, `//`, host, `..`) |
| `app` | `string` | sí | nombre de la app, solo para mostrar («Abierto desde»). El servidor deriva la app de origen de la autenticación, **nunca del cuerpo** |
| `pantalla` | `string` | sí | identificador de la pantalla (minúscula inicial; minúsculas, dígitos, `.`, `_`, `-`; hasta 64). Viaja como `pantalla_origen`; si no cumple el patrón se omite |
| `procesos` | `{ codigo, nombre }[]` | sí | el mapa de procesos, que la app trae de Organización |
| `ordenSugerida` | `string \| null` | no | la orden que la pantalla tiene abierta. **Sugerencia**: solo viaja si quien reporta marca la casilla. Solo se acepta si son dígitos; la validación de fondo es del servidor y de la app |
| `sedeInicial` | `Sede \| null` | no | sede de la sesión, si la app la conoce |
| `avisoQueja` | `string` | no | texto del aviso de tratamiento de datos para quien se queja. Por omisión, un texto genérico (**pendiente el texto oficial**) |
| `headers` | `() => Record<string,string>` | no | encabezados extra por llamada (p. ej. el token CSRF). Nunca el secreto de servicio: es del BFF |
| `tiposHabilitados` | `TipoEvento[] \| null` | no | los tipos que Organización acepta en este ambiente (`GET <apiBase>/eventos/tipos` → `tipos`). Sin lista, el formulario ofrece los de la v1 (falla cerrado) |
| `hayPqr` | `boolean` | no | la app ofrece «Registrar una PQR»: la queja deja de ofrecerse como evento |
| `compacto` | `boolean` | no | solo `ReportarEvento`: el botón como ícono (sidebar colapsado) |
| `v-model:abierto` | `boolean` | no | solo `ReportarEvento`: abrir o cerrar el panel desde fuera |

`EventosDeMiProceso` recibe `apiBase`, `headers` y `mostrarOrden` (**apagado por omisión**: la orden no
se muestra a menos que la app lo pida). Emite `abrir(id)` y `error`. `ReportarEvento` y
`EventoFormulario` emiten `reportado({ id, consecutivo, pendienteDeRevision })`, `error` y, el
formulario, `cancelar`.

## Qué dice el formulario y qué viaja

Campos: **tipo** (ver «Vocabulario» abajo), **proceso**, **sede**, **¿qué
pasó?** (texto libre), **fecha de ocurrencia**, **fecha en que te enteraste**, **¿llegó a alguien?**
(sí / no / no sé), **seguridad del paciente** (sí / no) y, solo si hay sugerencia **y se confirma**, la
**orden de servicio**. Si el tipo es **queja**: nombre de quien se queja, **un** medio de contacto
(correo o teléfono) y el aviso, que hay que aceptar.

### Vocabulario (plan PQR, 1.2)

Tipos: `no_conformidad`, `oportunidad_mejora`, `evento_seguridad_paciente` (detrás de un interruptor de
Organización) y `queja` (solo la v1). El formulario ofrece `tiposOfrecidos(tiposHabilitados, hayPqr)`:

- sin `tiposHabilitados` (o con una lista **vacía**, que se lee como «el servidor no contestó»), los de la
  v1 (`no_conformidad`, `queja`, `oportunidad_mejora`);
- con la lista, solo lo que trae, y **sin `queja`** si el vocabulario nuevo está activo (la lista trae
  `evento_seguridad_paciente`) o si la app ofrece «Registrar una PQR» (`hayPqr`): lo que dice alguien de
  fuera del laboratorio es una PQR;
- con `evento_seguridad_paciente` ofrecido, el «sí» de la pregunta de seguridad lo **propone** (D3): llega
  seleccionado y quien reporta puede cambiarlo; un tipo elegido a mano se respeta, y un «no» con el tipo
  propuesto lo devuelve a «sin elegir» y lo dice.

`queja` sigue en `TipoEvento` y en `ETIQUETA_TIPO` porque las filas v1 la conservan.

Reglas que el componente sostiene (no son opciones):

1. **La orden no viaja sin confirmar.** Sin marcar la casilla, el cuerpo ni siquiera lleva la llave `orden_servicio`.
2. **«No escribas nombres ni documentos»** va junto al texto libre y no se puede cerrar.
3. **El rechazo del portón no devuelve el texto.** Con un 422 de datos de pacientes se pintan los
   **nombres de las reglas** y se conserva lo escrito para que la persona lo corrija.
4. **El contacto de una queja** viaja **dentro del mismo `POST /eventos`** (llave `contacto`, solo si el tipo es queja) y sale del estado del componente apenas el reporte queda guardado. No hay una segunda llamada: quien reporta no tiene permiso de escribir el contacto aparte.
5. Las fechas viajan **con zona horaria** (instante ISO); el servidor rechaza las que no la traen.
6. El navegador **solo** llama a `${apiBase}/eventos…`. Nada más.

## Rutas que el BFF de la app anfitriona debe exponer

Solo estas dos, bajo `<apiBase>/eventos` (misma ruta de la app; el BFF reenvía a Organización con su
secreto de servicio y el token de la persona, y deriva de ahí quién reporta y la app de origen).
La orden de servicio viaja **solo en el cuerpo** de un reporte: nunca en una URL, un filtro, un log ni un mensaje de error.

| Método | Ruta | Cuerpo | Respuesta | Quién la llama |
|---|---|---|---|---|
| `POST` | `/eventos` | `ReporteEnvio` (abajo) | `201` con `{ id, consecutivo, pendiente_de_revision, … }`; **no devuelve el contacto** | formulario |
| `GET` | `/eventos?vista=mis_procesos` | — | `200` con una lista de `ResumenEvento`, sin texto libre | panel |

`ReporteEnvio`: `tipo` · `proceso_codigo` · `sede` · `descripcion` (1–4000) · `fecha_ocurrencia` ·
`fecha_conocimiento` (ambas con zona) · `llego_a_alguien` (`si`/`no`/`no_se`) · `seguridad_paciente`
(bool) · `pantalla_origen` (opcional) · `orden_servicio` (opcional, solo confirmada) · `contacto` (opcional, **solo si `tipo` es `queja`**: `{ nombre, medio: "correo"\|"telefono", contacto, aviso_aceptado: true }`; con otro tipo, 422 sobre el campo `contacto`). Cuerpo estricto:
una llave desconocida es 422. Valores de `tipo`: `no_conformidad`, `queja`, `oportunidad_mejora`,
`evento_seguridad_paciente` (si el interruptor de Organización está encendido; si no, 422 sobre `tipo`);
de `sede`: `oviedo`, `viva_palmas`, `domicilios`, `sabaneta`.

El nombre del campo en `loc`/`campo` es el del cuerpo (`proceso_codigo`, `orden_servicio`, `contacto`, …); el formulario lo traduce a su control.

`ResumenEvento`: `id` · `consecutivo` · `tipo` · `estado` · `proceso_codigo` · `sede` · `severidad` ·
`urgente` · `oculto` · `creado_en`; `plazo` (fecha ISO) es **opcional**: el panel lo pinta si llega.

### Códigos de error que el BFF debe pasar tal cual (mismo código, mismo cuerpo)

| Código | Cuándo | Qué hace el componente |
|---|---|---|
| `401` | sin sesión | «Tu sesión terminó…» |
| `403` | sin permiso de reportar | «No tienes permiso…» |
| `404` | el módulo de eventos está apagado en Organización | «Este módulo todavía no está disponible.» |
| `422` con `detail: { mensaje, reglas: [...] }` | **el portón de datos de pacientes rechazó el texto** | pinta los nombres de las reglas y conserva el texto |
| `422` con `detail: { errores: [{ codigo, campo, mensaje }] }` | validación de negocio (proceso desconocido, fecha futura, …) | marca los campos señalados y pinta su mensaje |
| `422` con `detail: [{ loc, msg, type }]` (la forma de FastAPI) | el cuerpo no cumple el esquema (p. ej. una orden que la API rechaza) | marca el campo de `loc`; nunca pinta `msg` ni lo escrito |
| `503` | **no están las reglas del portón**: no se guardó nada | «Ahora mismo no podemos revisar el texto…» |
| red caída | — | «No pudimos conectar…» |

Un `4xx` con mensaje propio del servidor (texto plano, hasta 300 caracteres) gana sobre el texto
cableado; el cuerpo de un `5xx` nunca se pinta. Un reporte guardado sin poder revisar el texto
responde `201` con `pendiente_de_revision: true` y el componente lo dice.

## Montaje

```vue
<ReportarEvento
  api-base="/mi-app/api"
  app="Pháros LIS"
  pantalla="control-calidad.liberacion"
  :procesos="procesos"
  :orden-sugerida="ordenAbierta"
/>
<EventosDeMiProceso api-base="/mi-app/api" @abrir="(id) => router.push(`/eventos/${id}`)" />
```

`ReportarEvento` va en el **pie del sidebar**, pero **no lo montes a mano allí**: lo monta
[`AccionesGlobales`](../acciones-globales/README.md), que define el lugar una vez para todas las apps.
`EventosDeMiProceso` va en la página del proceso.
Adopción: `scripts/sync-pharos-registry.sh --add components/ui/eventos/ReportarEvento.vue` (trae sus
compañeros), `--add components/ui/eventos/EventosDeMiProceso.vue` y `--add lib/eventosApi.ts`.

## Fuera de este componente

La bandeja global (Calidad y Cumplimiento), el detalle de un evento, el análisis, las acciones y el
cierre son de «Pháros · Organización» y no viajan por aquí. Este componente tampoco guarda nada en el
navegador: ni el borrador, ni el contacto.
