// Identidad mínima del paciente (estándar de búsqueda, German 2026-11-28): toda pantalla que
// muestre datos de UN paciente lleva, siempre y en el mismo orden,
//   nombre · tipo y número de documento · fecha de nacimiento · edad · (número de orden, si aplica).
// Enmascarado hasta revelar (D20): nombre con iniciales, documento •••+3, nacimiento sin día
// ni mes. La edad y el tipo de documento se ven siempre: no identifican solos.

import { enmascararDocumento, enmascararNombre } from './enmascarar'
import { edad as calcularEdad } from './tipos'

export interface IdentidadPaciente {
  nombre: string
  tipo?: string | null
  numero?: string | null
  /** ISO YYYY-MM-DD. */
  nacimiento?: string | null
  /** Si no viene, se calcula del nacimiento. */
  edad?: number | null
}

export const SIN_DATO = 'sin dato'

export function textoNombre(p: IdentidadPaciente, revelado: boolean): string {
  return revelado ? p.nombre : enmascararNombre(p.nombre)
}

/** «CC •••919» o «CC 0004107919». Sin número (p. ej. un hit por nombre del LIS): «Documento: sin dato». */
export function textoDocumento(p: IdentidadPaciente, revelado: boolean): string {
  if (!p.numero) return `Documento: ${SIN_DATO}`
  return `${p.tipo ?? '¿tipo?'} ${revelado ? p.numero : enmascararDocumento(p.numero)}`
}

/** «12/03/1980» o, oculto, «••/••/1980». */
export function textoNacimiento(p: IdentidadPaciente, revelado: boolean): string {
  if (!p.nacimiento) return `Nacimiento: ${SIN_DATO}`
  const [y, m, d] = p.nacimiento.split('-')
  return revelado ? `${d}/${m}/${y}` : `••/••/${y}`
}

export function textoEdad(p: IdentidadPaciente): string {
  const e = p.edad ?? (p.nacimiento ? calcularEdad(p.nacimiento) : null)
  if (e == null) return `Edad: ${SIN_DATO}`
  return e === 1 ? '1 año' : `${e} años`
}
