# Pháros · PQR — «Registrar una PQR» desde las apps del personal (plan PQR, 4.1)

El componente compartido para **registrar una PQR** (petición, queja, reclamo, sugerencia o
felicitación de un paciente o de alguien de fuera del laboratorio) desde cualquier app Pháros del
personal. Una sola definición para que no haya una copia por app. Este README **es su
especificación**.

> Es el **widget**. El **servidor** de las PQR es «Pháros · Organización», y **el navegador nunca habla
> con él**: lo hace el backend (BFF) de la propia app, con su secreto de servicio y el token de la
> persona. RFC 0013.

**Dónde va en la app:** no lo montes suelto en el sidebar. Lo monta
[`AccionesGlobales`](../acciones-globales/README.md), que define **una vez para todas las apps** dónde
van «Reportar un evento» y «Registrar una PQR». Suelto solo tiene sentido en una pantalla propia.

## Qué trae (se sincroniza verbatim)

| Entrada | Ruta | Qué es |
|---|---|---|
| `RegistrarPqr` | `app/components/ui/pqr/RegistrarPqr.vue` | el **botón** («Registrar una PQR») y el panel lateral que lo abre |
| `PqrFormulario` | `app/components/ui/pqr/PqrFormulario.vue` | el **formulario**, suelto |
| tipos y textos | `app/components/ui/pqr/types.ts` | enums, etiquetas, aviso provisional, mensajes de error (todo en «tú») |
| barrel | `app/components/ui/pqr/index.ts` | exporta lo anterior |
| cliente | `app/lib/pqrApi.ts` | `crearPqrApi({ apiBase, headers?, fetch? })` (una sola llamada) y `sondearAcciones(…)` |

**Dependencias por app:** usa `ui/button`, `ui/sheet`, `lib/utils`, `lib/eventosApi.ts` (reusa la
validación de la base), `ui/eventos/types.ts` (la lista de sedes) y el `<Icon>` único (`ui/icon` +
`assets/css/pharos-icons.css`, RFC 0008) para el ícono por omisión. Una app que todavía no usa `<Icon>`
instala `@iconify-json/lucide`, `@iconify-json/material-symbols` y `@iconify/tailwind` e importa
`pharos-icons.css` en su `main.css`; sin eso el ícono sale en blanco.
Los compañeros están declarados en `sync-pharos-registry.sh`. Solo contrato de tokens.

## Props que pasa la app anfitriona

| Prop | Tipo | Obligatoria | Notas |
|---|---|---|---|
| `apiBase` | `string` | sí | ruta **relativa al origen** de la propia app, `/<app>/api`; el componente añade `/pqr`. Se rechaza lo que no sea una ruta relativa |
| `app` | `string` | sí | nombre de la app, solo para mostrar |
| `pantalla` | `string` | sí | identificador de la pantalla, solo para mostrar («Abierto desde») |
| `marca` | `'lch' \| 'biuman'` | sí | la marca **de la app**. Elige el aviso de datos y qué campos aplican. **Nunca es un campo para la persona** y nunca viaja en el cuerpo: el servidor deriva la marca de la app que llama |
| `procesos` | `{ codigo, nombre }[]` | no | el mapa de procesos; sin lista no se muestra «Proceso relacionado» |
| `sedeInicial` | `Sede \| null` | no | sede de la sesión (solo LCH) |
| `ordenSugerida` | `string \| null` | no | la orden que la pantalla tiene abierta. Es una **sugerencia**: aparece un enlace «Usar la orden abierta» y solo se usa si quien registra lo pulsa (con la persona autorizando) |
| `puedeIrAEvento` | `boolean` | no | la app ofrece «Reportar un evento»: el aviso del principio trae el enlace para ir allá (emite `ir-a-evento`) |
| `headers` | `() => Record<string,string>` | no | encabezados extra por llamada (p. ej. CSRF). Nunca el secreto de servicio |
| `compacto` | `boolean` | no | solo `RegistrarPqr`: el botón como ícono (sidebar colapsado) |
| `v-model:abierto` | `boolean` | no | solo `RegistrarPqr`: abrir o cerrar el panel desde fuera |

Emite `registrada({ consecutivo, recibo })`, `error` y `ir-a-evento`; el formulario, además, `cancelar`.

## Qué dice el formulario y qué viaja

En este orden:

1. **Antes del primer campo:** «Si eres del laboratorio y quieres reportar algo de otro proceso,
   repórtalo como evento.» (la queja del personal sobre otro proceso es un evento interno, no una PQR).
2. **Tipo** (con su definición), **¿qué pides?** si es petición, y **¿las necesitas para una consulta
   o una urgencia?** si son copias (con «sí» se guarda como reclamo, provisional). **¿Cómo llegó?**
   (presencial, teléfono, correo, otro). **Sede** y **proceso relacionado**, opcionales y solo LCH.
3. **¿Qué dice la persona?** con la regla fija: «No escribas números de documento ni resultados aquí.
   Tus datos van en los campos de contacto.»
4. **Aviso de datos y autorización**, **antes** del contacto. El texto del aviso **no está escrito
   todavía** (lo escribe Cumplimiento): en su lugar se ve el marcador
   «[Aviso de datos de LCH — pendiente: lo escribe Cumplimiento]» y la versión provisional
   (`lch-pendiente-v0` / `biuman-pendiente-v0`), que se guarda con cada registro. **No se inventa texto
   legal.** La casilla «Le leí el aviso y autorizó» empieza **sin marcar**.
5. **Contacto de la persona (restringido)**, solo si autorizó: nombre, ¿por dónde quiere la respuesta?,
   correo o teléfono, dirección y entidad (opcionales) y, solo LCH, la orden de servicio (opcional).
   Todos con `autocomplete="off"`. Desmarcar la casilla borra lo escrito ahí.

Reglas que el componente sostiene (no son opciones):

1. **Sin autorización no viaja contacto ni orden.** El cuerpo ni siquiera lleva la llave `contacto`;
   la PQR se registra igual y Comunicaciones ve «sin contacto: no autorizó».
2. **La marca nunca viaja ni se pregunta** en una app de marca.
3. **Tras registrar se ven solo el consecutivo y el recibo**, y el formulario se vacía. Quien registra
   no tiene lista «mis PQR»: escribe una vez.
4. **El rechazo del portón no devuelve el texto**: se pintan los nombres de las reglas y lo escrito se
   conserva para corregirlo.
5. El formato de la orden de servicio **lo valida el servidor**; el componente solo pide dígitos.
6. El navegador **solo** llama a `${apiBase}/pqr`. Nada más. Nada se guarda en el navegador.

## Rutas que el BFF de la app anfitriona debe exponer

Bajo `<apiBase>` (misma ruta de la app). El BFF reenvía a Organización con su secreto de servicio y el
token de la persona; Organización deriva de ahí quién registra, la app de origen y la marca. El texto,
el contacto y la orden viajan **solo en el cuerpo**: nunca en una URL, un log ni un mensaje de error.
El BFF **no guarda copia** de la PQR ni registra el cuerpo en sus logs.

| Método | Ruta | Cuerpo | Respuesta | Quién la llama |
|---|---|---|---|---|
| `POST` | `/pqr` | `RegistroPqrEnvio` (abajo) | `201` con `{ consecutivo, recibo }` | formulario |
| `GET` | `/pqr/disponible` | — | `200` con `{ "disponible": true }` si el **interruptor de la app** está encendido y Organización está configurada; `404` si no | la app (o `sondearAcciones`) para decidir si muestra la acción |

**El interruptor:** cada app tiene uno propio, del lado del servidor y **apagado por omisión en
producción**. Apagado, las dos rutas responden `404` y la acción no se muestra. El componente no lo
lee directo: la app se lo dice a `AccionesGlobales` con `pqr`.

`RegistroPqrEnvio` (cuerpo estricto: una llave desconocida es `422`):
`tipo` (`peticion`, `queja`, `reclamo`, `sugerencia`, `felicitacion`) · `via` (`presencial`, `telefono`,
`correo`, `otro`) · `descripcion` (1–4000) · `autorizacion` (`autorizo` / `no_autorizo`) ·
`aviso_version` (lista cerrada por marca en el servidor) · `peticion_clase` (`general`, `informacion`,
`copias`; solo petición) · `copias_para_consulta_o_urgencia` (bool, solo copias) · `sede` (opcional,
solo LCH) · `proceso_codigo` (opcional, solo LCH) · `autoriza_como` (`titular` / `representante`, solo
con autorización) · `contacto` (solo con autorización: `{ nombre, medio, contacto }` juntos o ninguno,
`direccion`, `entidad`, `orden_servicio`; al menos un dato).

### Códigos de error que el BFF debe pasar tal cual (mismo código, mismo cuerpo)

| Código | Cuándo | Qué hace el componente |
|---|---|---|
| `401` | sin sesión | «Tu sesión terminó…» |
| `403` | la persona no puede registrar PQR en Organización | «No tienes permiso para registrar una PQR…» |
| `404` | el interruptor de la app o el módulo de Organización están apagados | «Esto no está disponible ahora.» |
| `422` con `detail: { mensaje, reglas: [...] }` | **el portón de datos rechazó el texto** | pinta los nombres de las reglas y conserva el texto |
| `422` con `detail: { errores: [{ codigo, campo, mensaje }] }` | validación de negocio (aviso desconocido, proceso desconocido, …) | pinta el mensaje del servidor y marca el campo |
| `422` con `detail: [{ loc, msg, type }]` | el cuerpo no cumple el esquema | marca el campo del **último** segmento de `loc` (`contacto.orden_servicio` → la orden); nunca pinta `msg` ni lo escrito |
| `503` | no están las reglas del portón y no se guardó nada | «Ahora mismo no podemos revisar el texto…» |
| red caída | — | «Se cortó la conexión y no sabemos si quedó registrada. Antes de registrarla otra vez, pregunta a Comunicaciones si les llegó.» |

**En pantalla y en el evento `error` va siempre el texto de la PQR de cada caso**, nunca el `detail`
crudo del servidor. La única excepción es el `422` de negocio (`detail.errores[].mensaje`), que
Organización ya escribe para la persona. Los nombres de regla del portón se filtran a
`^[a-z0-9_.-]{1,64}$` antes de pintarlos o emitirlos. El campo que señala el servidor se marca con su
mensaje debajo (`aria-describedby`).

**El panel no se pierde por accidente:** mientras el formulario tiene algo escrito o muestra el
resultado (que se ve una sola vez), un clic fuera o `Esc` no lo cierran; solo la X o los botones.
Al registrar, el foco pasa al resultado.

## El aviso de datos (provisional)

`AVISO_PENDIENTE` y `AVISO_VERSION_PROVISIONAL` viven en `types.ts`, juntos. Cuando Cumplimiento
entregue el texto de una marca: se cambian **las dos** constantes de esa marca en ese único lugar (un
texto nuevo es una versión nueva), Organización agrega la versión a su lista cerrada, y el modelo de
cada versión queda en el historial de este archivo. Hasta entonces, el marcador se ve tal cual.

## Fuera de este componente

La bandeja de Comunicaciones, el detalle, la respuesta y el cierre de una PQR son de «Pháros ·
Organización». Este componente no lee PQR: solo registra.
