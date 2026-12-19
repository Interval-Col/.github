// Tipos y textos del componente «Registrar una PQR» de Pháros · Organización (plan PQR, 4.1).
//
// Las formas de abajo son las del contrato de la API de PQR de Organización tal como las reenvía
// el BFF de la app anfitriona. Los valores de los enums son los que acepta esa API; las etiquetas
// son las que lee la persona. Todo el español va en «tú».
//
// 🛑 Sin datos de pacientes ni de personas reales en ningún ejemplo de este archivo.
// 🛑 Este repositorio es PÚBLICO: nada de hosts internos, nombres de secretos ni formatos de
//    consecutivos u órdenes. El formato de la orden lo valida el servidor, no este componente.

/** La marca la pone la app anfitriona (nunca la persona que registra en una app de marca). */
export type MarcaPqr = 'lch' | 'biuman'
export type TipoPqr = 'peticion' | 'queja' | 'reclamo' | 'sugerencia' | 'felicitacion'
export type ClasePeticion = 'general' | 'informacion' | 'copias'
/** `web` es de la entrada pública: una app del personal nunca la envía. */
export type ViaPqr = 'presencial' | 'telefono' | 'correo' | 'otro'
export type MedioRespuesta = 'correo' | 'telefono'

export const TIPOS_PQR: { id: TipoPqr, label: string, definicion: string }[] = [
  { id: 'peticion', label: 'Petición', definicion: 'Pides algo: un servicio, información o copias.' },
  { id: 'queja', label: 'Queja', definicion: 'No estás conforme con cómo te atendió una persona del laboratorio.' },
  { id: 'reclamo', label: 'Reclamo', definicion: 'No estás conforme con el servicio que recibiste.' },
  { id: 'sugerencia', label: 'Sugerencia', definicion: 'Nos propones una mejora.' },
  { id: 'felicitacion', label: 'Felicitación', definicion: 'Quieres reconocer a una persona o a un proceso.' },
]

export const CLASES_PETICION: { id: ClasePeticion, label: string }[] = [
  { id: 'general', label: 'Algo general' },
  { id: 'informacion', label: 'Información' },
  { id: 'copias', label: 'Copias' },
]

export const VIAS_PQR: { id: ViaPqr, label: string }[] = [
  { id: 'presencial', label: 'Presencial' },
  { id: 'telefono', label: 'Teléfono' },
  { id: 'correo', label: 'Correo' },
  { id: 'otro', label: 'Otro' },
]

// ── El aviso de datos (diseño pqr-v1 §11) ─────────────────────────────────────────────────────
// ⚠️ PROVISIONAL. El texto del aviso NO está escrito todavía: lo escribe Cumplimiento y
// Comunicaciones revisa cómo suena. Aquí no se inventa ningún texto legal. Mientras el marcador
// esté, la versión de abajo se guarda con cada registro y lo dice. Cuando llegue el texto real,
// se cambian LAS DOS constantes en este único lugar (un texto nuevo es una versión nueva) y el
// servidor agrega la versión nueva a su lista cerrada por marca.
export const AVISO_VERSION_PROVISIONAL: Record<MarcaPqr, string> = {
  lch: 'lch-pendiente-v0',
  biuman: 'biuman-pendiente-v0',
}
export const AVISO_PENDIENTE: Record<MarcaPqr, string> = {
  lch: '[Aviso de datos de LCH — pendiente: lo escribe Cumplimiento]',
  biuman: '[Aviso de datos de Biuman — pendiente: lo escribe Cumplimiento]',
}

/** Contacto de la persona. Solo viaja si autorizó; nombre, medio y contacto van juntos. */
export interface ContactoPqr {
  nombre?: string
  medio?: MedioRespuesta
  contacto?: string
  direccion?: string
  entidad?: string
  /** Solo LCH. El formato lo valida el servidor; nunca se comprueba que exista. */
  orden_servicio?: string
}

/** Cuerpo de `POST {apiBase}/pqr`. Lo que no viaja aquí (quién registra, la app de origen y la
 *  marca) lo deriva el servidor de la sesión y del secreto de servicio del BFF, nunca del navegador. */
export interface RegistroPqrEnvio {
  tipo: TipoPqr
  via: ViaPqr
  descripcion: string
  autorizacion: 'autorizo' | 'no_autorizo'
  aviso_version: string
  peticion_clase?: ClasePeticion
  copias_para_consulta_o_urgencia?: boolean
  sede?: string
  proceso_codigo?: string
  autoriza_como?: 'titular' | 'representante'
  contacto?: ContactoPqr
}

/** Respuesta de `POST {apiBase}/pqr` (201): el consecutivo y el recibo, y nada más se muestra. */
export interface PqrRegistrada {
  consecutivo: string
  recibo: string
  [otro: string]: unknown
}

export type CausaDeErrorPqr = 'phi' | 'validacion' | 'reglas' | 'sesion' | 'permiso' | 'apagado' | 'red' | 'otro'

export interface ErrorDePqr {
  causa: CausaDeErrorPqr
  /** Una frase en «tú», lista para pintar. Nunca incluye lo que escribió la persona. */
  mensaje: string
  /** Solo para `phi`: los NOMBRES de las reglas que saltaron, nunca el texto. */
  reglas?: string[]
  /** Solo para `validacion`: los campos que el servidor señaló. */
  campos?: string[]
}

export const TEXTOS_PQR = {
  boton: 'Registrar una PQR',
  titulo: 'Registrar una PQR',
  descripcion: 'Lo que manifiesta un paciente o alguien de fuera del laboratorio. La atiende Comunicaciones.',
  abiertoDesde: 'Abierto desde',
  avisoEvento: 'Si eres del laboratorio y quieres reportar algo de otro proceso, repórtalo como evento.',
  irAEvento: 'Ir a reportar un evento',
  irAEventoConfirma: 'Ya escribiste algo en esta PQR. Si vas al reporte de evento, lo que escribiste aquí se borra.',
  irAEventoSeguir: 'Seguir con la PQR',
  irAEventoDescartar: 'Borrar e ir al evento',
  tipo: 'Tipo',
  clase: '¿Qué pides?',
  copias: '¿Las necesitas para una consulta o una urgencia?',
  copiasElige: 'Elige',
  copiasReclamo: 'Si dices que sí, esta petición se guarda como reclamo (provisional) y toma el mismo plazo.',
  via: '¿Cómo llegó?',
  sede: 'Sede',
  sedeSinIndicar: 'Sin indicar',
  proceso: 'Proceso relacionado',
  procesoNoSe: 'Aún no lo sé',
  quePaso: '¿Qué dice la persona?',
  quePasoPlaceholder: 'Cuéntalo con tus palabras, sin datos de personas.',
  reglaPhi: 'No escribas números de documento ni resultados aquí. Tus datos van en los campos de contacto.',
  avisoTitulo: 'Aviso de datos y autorización',
  avisoLeer: 'Léelo en voz alta a la persona. Se guarda la versión del aviso (provisional) y la hora.',
  autoriza: 'Le leí el aviso y autorizó',
  representante: 'Habla como representante (por ejemplo, de un menor)',
  sinAutorizacion: 'Sin autorización la PQR se registra igual, sin contacto ni orden de servicio. Comunicaciones verá «sin contacto: no autorizó» y no podrá responderle a esta persona.',
  contactoTitulo: 'Contacto de la persona (restringido)',
  contactoNota: 'Se guarda solo porque autorizó. Tú lo escribes una vez y no lo vuelves a ver; lo lee solo Comunicaciones.',
  nombre: 'Nombre',
  medio: '¿Por dónde quiere la respuesta?',
  correo: 'Correo',
  telefono: 'Teléfono',
  contacto: 'Correo o teléfono',
  direccion: 'Dirección (opcional)',
  entidad: 'Entidad (opcional)',
  orden: 'Orden de servicio (opcional)',
  ordenAyuda: 'Solo se guarda si la confirmas con la persona; no se comprueba que exista.',
  ordenUsar: (orden: string) => `Usar la orden abierta: ${orden}`,
  ordenSinMarca: 'Esta marca no pide orden de servicio todavía.',
  enviar: 'Registrar la PQR',
  enviando: 'Enviando…',
  cancelar: 'Cancelar',
  cerrar: 'Cerrar',
  otra: 'Registrar otra',
  registrada: 'Quedó registrada.',
  consecutivo: 'Consecutivo',
  recibo: 'Recibo',
  registradaNota: 'Escribes una vez y recibes solo estos dos códigos: no hay lista «mis PQR» ni se vuelve a mostrar lo que escribiste. Comunicaciones la atiende.',
  faltaDescripcion: 'Escribe qué dice la persona.',
  faltaCopias: 'Indica si las copias son para una consulta o una urgencia.',
  faltaTrio: 'El nombre y el correo o teléfono van juntos.',
  contactoCorto: 'El correo o teléfono es muy corto.',
  ordenDigitos: 'La orden solo lleva dígitos.',
  rechazoPhi: 'No se guardó.',
  rechazoPhiReglas: 'Reglas que saltaron',
  rechazoPhiPie: 'No mostramos el texto que escribiste. Quita el dato y envía de nuevo.',
  campoRevisar: 'Revisa este campo.',
} as const

/** Los mensajes de error, en «tú». Cuando el servidor manda uno propio (4xx), gana el del servidor. */
export const ERRORES_PQR: Record<CausaDeErrorPqr, string> = {
  phi: `${TEXTOS_PQR.rechazoPhi} ${TEXTOS_PQR.reglaPhi}`,
  validacion: 'Revisa los campos marcados antes de enviar.',
  reglas: 'Ahora mismo no podemos revisar el texto. No se guardó nada: intenta de nuevo en unos minutos.',
  sesion: 'Tu sesión terminó. Vuelve a entrar y repite el registro.',
  permiso: 'No tienes permiso para registrar una PQR. Pídelo a quien administra tu acceso.',
  apagado: 'Esto no está disponible ahora.',
  red: 'Se cortó la conexión y no sabemos si quedó registrada. Antes de registrarla otra vez, pregunta a Comunicaciones si les llegó.',
  otro: 'Algo salió mal y no se guardó. Intenta de nuevo; si sigue, avisa a Comunicaciones.',
}

/** Una petición de copias para una consulta o una urgencia se guarda como reclamo (pqr-v1 §1, provisional). */
export const seGuardaComoReclamo = (f: { tipo: TipoPqr | '', peticion_clase: ClasePeticion, copias_urgencia: '' | 'si' | 'no' }) =>
  f.tipo === 'peticion' && f.peticion_clase === 'copias' && f.copias_urgencia === 'si'

/** ¿Puede un registro de esta marca llevar orden de servicio? Biuman todavía no (pqr-v1 §5.3). */
export const pideOrden = (marca: MarcaPqr) => marca === 'lch'

// ── La mitad pura del formulario (se prueba sola: scripts/test_eventos_registry.mjs) ──────────

/** El estado del formulario, tal como lo edita la persona. */
export interface FormularioPqr {
  tipo: TipoPqr
  peticion_clase: ClasePeticion
  copias_urgencia: '' | 'si' | 'no'
  via: ViaPqr
  sede: string
  proceso: string
  descripcion: string
  autoriza: boolean
  representante: boolean
  nombre: string
  medio: MedioRespuesta
  contacto: string
  direccion: string
  entidad: string
  orden: string
}

export const formularioVacio = (sedeInicial: string | null = null): FormularioPqr => ({
  tipo: 'peticion',
  peticion_clase: 'general',
  copias_urgencia: '',
  via: 'presencial',
  sede: sedeInicial ?? '',
  proceso: '',
  descripcion: '',
  autoriza: false,
  representante: false,
  nombre: '',
  medio: 'correo',
  contacto: '',
  direccion: '',
  entidad: '',
  orden: '',
})

/** ¿Escribió algo la persona? (lo que se perdería al cerrar el panel). */
export function formularioSucio(f: FormularioPqr, sedeInicial: string | null = null): boolean {
  const v = formularioVacio(sedeInicial)
  return (Object.keys(v) as (keyof FormularioPqr)[]).some(k => f[k] !== v[k])
}

const limpio = (s: string) => s.trim()
export const SOLO_DIGITOS = /^\d+$/

/** Lo que falta, en palabras, antes de enviar; `null` cuando puede ir. */
export function faltaDelRegistro(f: FormularioPqr): string | null {
  if (!limpio(f.descripcion)) return TEXTOS_PQR.faltaDescripcion
  if (f.tipo === 'peticion' && f.peticion_clase === 'copias' && !f.copias_urgencia) return TEXTOS_PQR.faltaCopias
  if (f.autoriza) {
    const par = [limpio(f.nombre), limpio(f.contacto)]
    if (par.some(Boolean) && !par.every(Boolean)) return TEXTOS_PQR.faltaTrio
    if (limpio(f.contacto) && limpio(f.contacto).length < 3) return TEXTOS_PQR.contactoCorto
    if (limpio(f.orden) && !SOLO_DIGITOS.test(limpio(f.orden))) return TEXTOS_PQR.ordenDigitos
  }
  return null
}

/**
 * El cuerpo de `POST {apiBase}/pqr`. Reglas que no son opciones:
 *   • sin autorización NO van ni `contacto` ni `autoriza_como` (lo escrito en esos campos se descarta);
 *   • la marca NUNCA viaja: solo elige la versión del aviso; el servidor la deriva de la app;
 *   • Biuman no lleva sede, proceso ni orden de servicio (todavía no tiene esas listas ni ese formato).
 */
export function construirCuerpo(f: FormularioPqr, marca: MarcaPqr): RegistroPqrEnvio {
  const lch = marca === 'lch'
  const cuerpo: RegistroPqrEnvio = {
    tipo: f.tipo,
    via: f.via,
    descripcion: limpio(f.descripcion),
    autorizacion: f.autoriza ? 'autorizo' : 'no_autorizo',
    aviso_version: AVISO_VERSION_PROVISIONAL[marca],
  }
  if (f.tipo === 'peticion') cuerpo.peticion_clase = f.peticion_clase
  if (f.tipo === 'peticion' && f.peticion_clase === 'copias' && f.copias_urgencia) {
    cuerpo.copias_para_consulta_o_urgencia = f.copias_urgencia === 'si'
  }
  if (lch && f.sede) cuerpo.sede = f.sede
  if (lch && f.proceso) cuerpo.proceso_codigo = f.proceso
  if (f.autoriza) {
    cuerpo.autoriza_como = f.representante ? 'representante' : 'titular'
    const c: ContactoPqr = {}
    if (limpio(f.nombre) || limpio(f.contacto)) {
      c.nombre = limpio(f.nombre)
      c.medio = f.medio
      c.contacto = limpio(f.contacto)
    }
    if (limpio(f.direccion)) c.direccion = limpio(f.direccion)
    if (limpio(f.entidad)) c.entidad = limpio(f.entidad)
    if (pideOrden(marca) && limpio(f.orden)) c.orden_servicio = limpio(f.orden)
    if (Object.keys(c).length) cuerpo.contacto = c
  }
  return cuerpo
}

/** El nombre de un campo del cuerpo (o de `contacto.*`) → el control del formulario que lo muestra. */
export const CAMPO_CLIENTE_PQR: Record<string, keyof FormularioPqr> = {
  tipo: 'tipo',
  via: 'via',
  sede: 'sede',
  proceso_codigo: 'proceso',
  descripcion: 'descripcion',
  peticion_clase: 'peticion_clase',
  copias_para_consulta_o_urgencia: 'copias_urgencia',
  autorizacion: 'autoriza',
  aviso_version: 'autoriza',
  autoriza_como: 'representante',
  nombre: 'nombre',
  medio: 'medio',
  contacto: 'contacto',
  direccion: 'direccion',
  entidad: 'entidad',
  orden_servicio: 'orden',
}

/** Los campos que señaló el servidor, traducidos a controles del formulario (los desconocidos se ignoran). */
export function camposDelCliente(campos: readonly string[] | undefined): (keyof FormularioPqr)[] {
  const fuera = new Set<keyof FormularioPqr>()
  for (const c of campos ?? []) { const k = CAMPO_CLIENTE_PQR[c]; if (k) fuera.add(k) }
  return [...fuera]
}
