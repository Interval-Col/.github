// pqrApi — el cliente de «Registrar una PQR» de Pháros · Organización, UNA fábrica compartida.
//
// 🔑 RFC 0013: el navegador habla SOLO con el backend de su propia app. Este cliente recibe
// `apiBase` (la ruta de la app anfitriona, relativa al origen, p. ej. `/<app>/api`) y llama
// únicamente a `${apiBase}/pqr…`. El navegador NUNCA habla con Organización: el BFF de la
// anfitriona reenvía con su secreto de servicio y el token de la persona.
//
// Reusa la validación de la base y la lectura de errores del cliente de eventos (misma forma de
// error en los dos módulos de Organización) y pone encima los mensajes propios de la PQR.
//
// 🛑 Los errores NUNCA llevan lo que la persona escribió, y aquí no se registra ningún cuerpo.
import { interpretarError, normalizarBase } from './eventosApi'
import type { FetchLike } from './eventosApi'
import { ERRORES } from '../components/ui/eventos/types'
import { ERRORES_PQR } from '../components/ui/pqr/types'
import type { ErrorDePqr, PqrRegistrada, RegistroPqrEnvio } from '../components/ui/pqr/types'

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

/** Traduce la respuesta de error del BFF a un `ErrorDePqr`. Exportada para probarla sola.
 *  Un mensaje propio del servidor (4xx, texto corto y plano) gana; si no, el de la PQR. */
export function interpretarErrorPqr(status: number, cuerpo: unknown): ErrorDePqr {
  const base = interpretarError(status, cuerpo)
  // La lectura compartida pone el texto genérico de EVENTOS cuando el servidor no mandó uno propio:
  // ese texto se cambia por el de la PQR. Un mensaje propio del servidor se deja tal cual.
  const mensaje = base.mensaje === ERRORES[base.causa] ? ERRORES_PQR[base.causa] : base.mensaje
  return { ...base, mensaje }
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
 * `GET {apiBase}/pqr/disponible`). Falla cerrado: cualquier respuesta que no sea un éxito —el 404 del
 * interruptor apagado, 401, red caída— deja esa acción en `false`, sin ruido. Es opcional: una app
 * que ya sabe sus banderas por otro lado se las pasa directo a `AccionesGlobales`.
 */
export async function sondearAcciones(opciones: PqrApiOpciones): Promise<DisponibilidadAcciones> {
  const base = normalizarBase(opciones.apiBase)
  const llamar: FetchLike = opciones.fetch ?? ((url, init) => globalThis.fetch(url, init))
  const pedir = async (ruta: string): Promise<unknown | undefined> => {
    try {
      const res = await llamar(`${base}${ruta}`, {
        method: 'GET',
        headers: { Accept: 'application/json', ...(opciones.headers?.() ?? {}) },
        credentials: 'same-origin',
      })
      if (!res.ok) return undefined
      try { return await res.json() } catch { return null }
    } catch {
      return undefined
    }
  }
  const [ev, pqr] = await Promise.all([pedir('/eventos/disponible'), pedir('/pqr/disponible')])
  let procesos: { codigo: string, nombre: string }[] = []
  if (ev !== undefined) {
    const mapa = await pedir('/eventos/procesos')
    procesos = Array.isArray(mapa)
      ? mapa
          .filter((p): p is { codigo: string, nombre: string } => !!p && typeof p.codigo === 'string' && typeof p.nombre === 'string')
          .map(p => ({ codigo: p.codigo, nombre: p.nombre }))
      : []
  }
  // Un evento necesita el mapa de procesos: sin mapa, la acción no se ofrece.
  return { eventos: ev !== undefined && procesos.length > 0, pqr: pqr !== undefined, procesos }
}
