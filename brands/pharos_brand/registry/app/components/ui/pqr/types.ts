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
  avisoLeer: 'Léelo en voz alta a la persona. Se guarda la versión del aviso (provisional) y la hora. Si es una felicitación, el aviso dice que se comparte con la persona o el proceso felicitado.',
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
  red: 'No pudimos conectar. Revisa tu conexión e intenta de nuevo.',
  otro: 'Algo salió mal y no se guardó. Intenta de nuevo; si sigue, avisa a Comunicaciones.',
}

/** Una petición de copias para una consulta o una urgencia se guarda como reclamo (pqr-v1 §1, provisional). */
export const seGuardaComoReclamo = (f: { tipo: TipoPqr | '', peticion_clase: ClasePeticion, copias_urgencia: '' | 'si' | 'no' }) =>
  f.tipo === 'peticion' && f.peticion_clase === 'copias' && f.copias_urgencia === 'si'

/** ¿Puede un registro de esta marca llevar orden de servicio? Biuman todavía no (pqr-v1 §5.3). */
export const pideOrden = (marca: MarcaPqr) => marca === 'lch'
