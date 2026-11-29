// Identidad mínima del paciente (estándar de búsqueda, German 2026-11-28): toda pantalla que
// muestre datos de UN paciente lleva, siempre y en el mismo orden,
//   nombre · tipo y número de documento · fecha de nacimiento · edad · (número de orden, si aplica).
// Enmascarado hasta revelar (D20): nombre con iniciales, documento y orden •••+3, nacimiento
// sólo con el año. La edad y el tipo de documento se ven siempre: no identifican solos.
// La edad sale SIEMPRE de la fecha de nacimiento, en la unidad que sirve (German, 2026-11-29):
// menos de 1 mes en días, menos de 2 años en meses, desde ahí en años.

import { enmascararDocumento, enmascararNombre } from './enmascarar'

export interface IdentidadPaciente {
  nombre: string
  tipo?: string | null
  numero?: string | null
  /** ISO YYYY-MM-DD. */
  nacimiento?: string | null
  /**
   * La edad como la escribe la fuente («3 meses», «46 años»). Sólo se usa si no hay fecha de
   * nacimiento: con ella, la edad siempre se calcula.
   */
  edadFuente?: string | null
}

export const SIN_DATO = 'sin dato'

export function textoNombre(p: IdentidadPaciente, revelado: boolean): string {
  return revelado ? p.nombre : enmascararNombre(p.nombre)
}

/**
 * «CC •••919» o «CC 0004107919»; sin tipo, sólo el número. Sin número (p. ej. un hit por nombre
 * del LIS): «Documento: sin dato». En una celda bajo el encabezado «Documento», pasa
 * `conEtiqueta: false` y sale sólo «sin dato».
 */
export function textoDocumento(p: IdentidadPaciente, revelado: boolean, conEtiqueta = true): string {
  if (!p.numero) return conEtiqueta ? `Documento: ${SIN_DATO}` : SIN_DATO
  const numero = revelado ? p.numero : enmascararDocumento(p.numero)
  return p.tipo ? `${p.tipo} ${numero}` : numero
}

/** «Orden •••123» o «Orden 000123». */
export function textoOrden(orden: string, revelado: boolean): string {
  return `Orden ${revelado ? orden : enmascararDocumento(orden)}`
}

/** «12/03/1980» o, oculto, «••/••/1980». */
export function textoNacimiento(p: IdentidadPaciente, revelado: boolean, conEtiqueta = true): string {
  if (!p.nacimiento) return conEtiqueta ? `Nacimiento: ${SIN_DATO}` : SIN_DATO
  const [y, m, d] = p.nacimiento.split('-')
  return revelado ? `${d}/${m}/${y}` : `••/••/${y}`
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Edad desde `YYYY-MM-DD` a `hoy` (fecha local): «12 días», «5 meses», «46 años». */
export function edadDesdeNacimiento(nacimiento: string, hoy = new Date()): string | null {
  const [y, m, d] = nacimiento.split('-').map(Number) as [number, number, number]
  if (!y || !m || !d) return null
  const ty = hoy.getFullYear(), tm = hoy.getMonth() + 1, td = hoy.getDate()
  let meses = (ty - y) * 12 + (tm - m)
  if (td < d) meses--
  if (meses < 0) return null
  if (meses < 1) {
    const dias = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, d)) / 86_400_000)
    return plural(dias, 'día', 'días')
  }
  if (meses < 24) return plural(meses, 'mes', 'meses')
  return plural(Math.floor(meses / 12), 'año', 'años')
}

export function textoEdad(p: IdentidadPaciente, conEtiqueta = true, hoy = new Date()): string {
  const e = (p.nacimiento ? edadDesdeNacimiento(p.nacimiento, hoy) : null) ?? (p.edadFuente?.trim() || null)
  if (e == null) return conEtiqueta ? `Edad: ${SIN_DATO}` : SIN_DATO
  return e
}
