// pqrApi — el cliente de «Registrar una PQR» de Pháros · Organización, UNA fábrica compartida.
//
// 🔑 RFC 0013: el navegador habla SOLO con el backend de su propia app. Este cliente recibe
// `apiBase` (la ruta de la app anfitriona, relativa al origen, p. ej. `/<app>/api`) y llama
// únicamente a `${apiBase}/pqr…`. El navegador NUNCA habla con Organización: el BFF de la
// anfitriona reenvía con su secreto de servicio y el token de la persona.
//
// Reusa la validación de la base del cliente de eventos; la lectura de errores es propia (más
// estricta: nunca pinta el `detail` crudo del servidor).
//
// 🛑 Los errores NUNCA llevan lo que la persona escribió, y aquí no se registra ningún cuerpo.
import { normalizarBase } from './eventosApi'
import type { FetchLike } from './eventosApi'
import { ERRORES_PQR } from '../components/ui/pqr/types'
import type { CausaDeErrorPqr, ErrorDePqr, PqrRegistrada, RegistroPqrEnvio } from '../components/ui/pqr/types'

export interface PqrApiOpciones {
  /** Ruta de la app anfitriona, relativa al origen. Ejemplo genérico: `/mi-app/api`. */
  apiBase: string
  /** Encabezados extra por llamada (CSRF, etc.). Nunca el secreto de servicio: ese es del BFF. */
  headers?: () => Record<string, string>
  /** Para pruebas. Por omisión, el `fetch` del navegador. */
  fetch?: FetchLike
}

export class ErrorPqrApi extends Error {
  readonly detalle: ErrorDePqr
  readonly status: number
  constructor(status: number, detalle: ErrorDePqr) {
    super(detalle.mensaje)
    this.name = 'ErrorPqrApi'
    this.status = status
    this.detalle = detalle
  }
}

const REGLA = /^[a-z0-9_.-]{1,64}$/

function causaDe(status: number): CausaDeErrorPqr {
  if (status === 401) return 'sesion'
  if (status === 403) return 'permiso'
  if (status === 404) return 'apagado'
  if (status === 422) return 'validacion'
  if (status === 503) return 'reglas'
  // 502/504: el BFF no supo qué contestó Organización (tiempo agotado o respuesta rara); la PQR
  // pudo quedar guardada. «red» pide confirmar con Comunicaciones antes de reenviar: no duplica.
  if (status === 502 || status === 504) return 'red'
  return 'otro'
}

/** Un mensaje de validación del servidor solo se pinta si es texto corto y plano. */
function mensajeCorto(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const t = valor.trim()
  return t && t.length <= 300 && !/^[<{[]/.test(t) ? t : null
}

/**
 * Traduce la respuesta de error del BFF a un `ErrorDePqr`. Exportada para probarla sola.
 *
 * En pantalla y en el evento `error` va SIEMPRE el texto de la PQR para cada causa
 * (`ERRORES_PQR`): nunca el `detail` crudo del servidor («Not Found», «Missing capability…»,
 * «Not authenticated»). La única excepción es el 422 de negocio de Organización
 * (`detail.errores[].mensaje`), que ya viene escrito para la persona, en «tú».
 *   • 422 del portón: los NOMBRES de las reglas, filtrados a `^[a-z0-9_.-]{1,64}$`; nunca el texto.
 *   • 422 de esquema (FastAPI, `loc`): el ÚLTIMO segmento de `loc` (`contacto.orden_servicio` →
 *     `orden_servicio`), sin `msg` ni `input`, que pueden citar lo escrito.
 */
export function interpretarErrorPqr(status: number, cuerpo: unknown): ErrorDePqr {
  const detail = cuerpo && typeof cuerpo === 'object' ? (cuerpo as Record<string, unknown>).detail : undefined
  const obj = detail && typeof detail === 'object' && !Array.isArray(detail) ? detail as Record<string, unknown> : null
  if (status === 422 && obj && Array.isArray(obj.reglas)) {
    const reglas = obj.reglas.filter((r): r is string => typeof r === 'string' && REGLA.test(r))
    return { causa: 'phi', mensaje: ERRORES_PQR.phi, reglas }
  }
  if (status === 422 && obj && Array.isArray(obj.errores)) {
    const errores = obj.errores as { campo?: unknown, mensaje?: unknown }[]
    const campos = errores.map(e => e?.campo).filter((c): c is string => typeof c === 'string')
    const propio = errores.map(e => mensajeCorto(e?.mensaje)).find(Boolean)
    return { causa: 'validacion', mensaje: propio ?? ERRORES_PQR.validacion, campos }
  }
  if (status === 422 && Array.isArray(detail)) {
    const campos = detail
      .map((d) => {
        const loc = (d as { loc?: unknown } | null)?.loc
        const nombres = Array.isArray(loc) ? loc.filter((x): x is string => typeof x === 'string' && x !== 'body') : []
        return nombres[nombres.length - 1]
      })
      .filter((c): c is string => typeof c === 'string')
    return { causa: 'validacion', mensaje: ERRORES_PQR.validacion, campos }
  }
  const causa = causaDe(status)
  return { causa, mensaje: ERRORES_PQR[causa] }
}

export function crearPqrApi(opciones: PqrApiOpciones) {
  const base = normalizarBase(opciones.apiBase)
  const llamar: FetchLike = opciones.fetch ?? ((url, init) => globalThis.fetch(url, init))

  async function pedir<T>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> {
    const encabezados: Record<string, string> = { Accept: 'application/json', ...(opciones.headers?.() ?? {}) }
    if (cuerpo !== undefined) encabezados['Content-Type'] = 'application/json'
    let res: Response
    try {
      res = await llamar(`${base}/pqr${ruta}`, {
        method: metodo,
        headers: encabezados,
        credentials: 'same-origin',
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      })
    } catch {
      throw new ErrorPqrApi(0, { causa: 'red', mensaje: ERRORES_PQR.red })
    }
    if (!res.ok) {
      let cuerpoError: unknown = null
      try { cuerpoError = await res.json() } catch { /* cuerpo vacío o no JSON */ }
      throw new ErrorPqrApi(res.status, interpretarErrorPqr(res.status, cuerpoError))
    }
    return (await res.json()) as T
  }

  return {
    /** POST /pqr → 201 con `{ consecutivo, recibo }`. Es la ÚNICA llamada: quien registra no lee PQR. */
    registrar: (cuerpo: RegistroPqrEnvio) => pedir<PqrRegistrada>('POST', '', cuerpo),
  }
}

export type PqrApi = ReturnType<typeof crearPqrApi>

/** Lo que una app anfitriona necesita saber para pintar el bloque de acciones globales. */
export interface DisponibilidadAcciones {
  eventos: boolean
  pqr: boolean
  procesos: { codigo: string, nombre: string }[]
}

/**
 * Sondea, una vez, qué acciones globales están disponibles en la app anfitriona, contra las rutas
 * de SU BFF (`GET {apiBase}/eventos/disponible`, `GET {apiBase}/eventos/procesos`,
 * `GET {apiBase}/pqr/disponible`). Falla cerrado, sin ruido:
 *   • una redirección es un error (`redirect: 'error'`): la página de entrada del SSO no es un «sí»;
 *   • una acción está encendida SOLO si la respuesta es un éxito con un objeto JSON
 *     `{ "disponible": true }`. Un `false`, la llave ausente, un HTML con éxito, un 404, un 401 o la
 *     red caída la dejan apagada;
 *   • el mapa de procesos tiene que ser un arreglo JSON; cualquier otra cosa es «sin procesos».
 * Es opcional: una app que ya sabe sus banderas por otro lado se las pasa directo a `AccionesGlobales`.
 */
export async function sondearAcciones(opciones: PqrApiOpciones): Promise<DisponibilidadAcciones> {
  const base = normalizarBase(opciones.apiBase)
  const llamar: FetchLike = opciones.fetch ?? ((url, init) => globalThis.fetch(url, init))
  const pedir = async (ruta: string): Promise<unknown> => {
    try {
      const res = await llamar(`${base}${ruta}`, {
        method: 'GET',
        headers: { Accept: 'application/json', ...(opciones.headers?.() ?? {}) },
        credentials: 'same-origin',
        redirect: 'error',
      })
      if (!res.ok || res.redirected) return undefined
      return await res.json() // un HTML con 200 no es JSON: cae al catch
    } catch {
      return undefined
    }
  }
  const encendida = (r: unknown) => !!r && typeof r === 'object' && !Array.isArray(r) && (r as { disponible?: unknown }).disponible === true
  const [ev, pqr] = await Promise.all([pedir('/eventos/disponible'), pedir('/pqr/disponible')])
  let procesos: { codigo: string, nombre: string }[] = []
  if (encendida(ev)) {
    const mapa = await pedir('/eventos/procesos')
    procesos = Array.isArray(mapa)
      ? mapa
          .filter((p): p is { codigo: string, nombre: string } => !!p && typeof p.codigo === 'string' && typeof p.nombre === 'string')
          .map(p => ({ codigo: p.codigo, nombre: p.nombre }))
      : []
  }
  // Un evento necesita el mapa de procesos: sin mapa, la acción no se ofrece.
  return { eventos: encendida(ev) && procesos.length > 0, pqr: encendida(pqr), procesos }
}
