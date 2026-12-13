<script setup lang="ts">
// AccionesGlobales — el bloque de ACCIONES GLOBALES del sidebar de toda app Pháros (plan PQR, 4.1).
//
// Por qué existe: «Reportar un evento» y «Registrar una PQR» van en el mismo lugar en todas las
// apps. Si cada app decide dónde y cómo las pone, un cambio de lugar son cinco PR distintos y las
// apps se separan. Aquí se define UNA vez: qué acciones hay, en qué orden, cómo se ven expandidas
// y con el sidebar colapsado, y cómo se pasa de una a otra. Una app lo monta una sola vez en el pie
// de su sidebar (encima del bloque de la persona) y, desde ahí, cada cambio de este archivo le llega
// en su próxima sincronización del registry, sin tocar su código.
//
// Qué decide la app (y nada más): si cada acción está disponible (`eventos`, `pqr`: sus interruptores
// del lado del servidor), su marca, su `apiBase` y lo que ya sabe de la pantalla (procesos, sede,
// orden abierta). El navegador solo habla con el BFF de la app (RFC 0013), nunca con Organización.
//
// Spec: ./README.md
import { computed, ref } from 'vue'
import { MessageSquareWarning, MessagesSquare } from 'lucide-vue-next'
import { useSidebar } from '@/components/ui/sidebar/utils'
import { cn } from '@/lib/utils'
import ReportarEvento from '../eventos/ReportarEvento.vue'
import RegistrarPqr from '../pqr/RegistrarPqr.vue'
import type { ErrorDeEventos, ProcesoOpcion, Sede, TipoEvento } from '../eventos/types'
import type { ErrorDePqr, MarcaPqr } from '../pqr/types'
import type { FetchLike } from '@/lib/eventosApi'

const props = withDefaults(defineProps<{
  /** Ruta del BFF de la app, relativa al origen (`/<app>/api`). */
  apiBase: string
  /** Nombre de la app, tal como se lee («Pháros LIS»). Solo se muestra. */
  app: string
  /** Pantalla actual, como identificador (`minúsculas, dígitos, . _ -`). */
  pantalla: string
  /** La marca de la app. Nunca la elige la persona. */
  marca: MarcaPqr
  /** «Reportar un evento» disponible (interruptor de la app encendido y Organización configurada). */
  eventos?: boolean
  /** «Registrar una PQR» disponible (interruptor de la app encendido). */
  pqr?: boolean
  /** El mapa de procesos. Un evento lo necesita: sin procesos, «Reportar un evento» no aparece. */
  procesos?: ProcesoOpcion[]
  /** Los tipos de evento que Organización acepta en este ambiente (`GET {apiBase}/eventos/tipos`). */
  tiposEvento?: TipoEvento[] | null
  sedeInicial?: Sede | null
  /** Orden abierta en la pantalla: una SUGERENCIA que solo viaja si quien reporta la confirma. */
  ordenSugerida?: string | null
  /** Encabezados extra por llamada (CSRF). Nunca secretos de servicio. */
  headers?: () => Record<string, string>
  fetcher?: FetchLike
  /** Fuerza el modo ícono. Si no se pasa, sigue al sidebar (colapsado → íconos). */
  compacto?: boolean | null
  class?: string
}>(), {
  eventos: false,
  pqr: false,
  procesos: () => [],
  tiposEvento: null,
  sedeInicial: null,
  ordenSugerida: null,
  compacto: null,
})

const emit = defineEmits<{
  (e: 'reportado', evento: { id: string, consecutivo: string, pendienteDeRevision: boolean }): void
  (e: 'registrada', pqr: { consecutivo: string, recibo: string }): void
  (e: 'error', error: ErrorDeEventos | ErrorDePqr): void
}>()

// Fuera de un SidebarProvider (una pantalla suelta) no hay contexto: el bloque va expandido.
const sidebar = useSidebar(null)
const compactoEfectivo = computed(() => {
  if (props.compacto !== null) return props.compacto
  return !!sidebar && sidebar.state.value === 'collapsed' && !sidebar.isMobile.value
})

const verEventos = computed(() => props.eventos && props.procesos.length > 0)
const verPqr = computed(() => props.pqr)

const eventoAbierto = ref(false)
const pqrAbierta = ref(false)

/** Desde la PQR: «esto es de otro proceso» → se cierra la PQR y se abre el reporte de evento. */
function irAEvento() {
  pqrAbierta.value = false
  if (verEventos.value) eventoAbierto.value = true
}
</script>

<template>
  <div
    v-if="verEventos || verPqr"
    :class="cn('flex gap-1.5 px-2 pb-2', compactoEfectivo ? 'flex-col items-center' : 'flex-col', props.class)"
    role="group"
    aria-label="Acciones globales"
    data-pg-acciones-globales
  >
    <ReportarEvento
      v-if="verEventos"
      v-model:abierto="eventoAbierto"
      :api-base="apiBase"
      :app="app"
      :pantalla="pantalla"
      :procesos="procesos"
      :orden-sugerida="ordenSugerida"
      :sede-inicial="sedeInicial"
      :tipos-habilitados="tiposEvento"
      :hay-pqr="verPqr"
      :headers="headers"
      :fetcher="fetcher"
      :compacto="compactoEfectivo"
      :class="compactoEfectivo ? '' : 'w-full'"
      @reportado="emit('reportado', $event)"
      @error="emit('error', $event)"
    >
      <template #icono>
        <MessageSquareWarning class="size-4" aria-hidden="true" />
      </template>
    </ReportarEvento>

    <RegistrarPqr
      v-if="verPqr"
      v-model:abierto="pqrAbierta"
      :api-base="apiBase"
      :app="app"
      :pantalla="pantalla"
      :marca="marca"
      :procesos="procesos"
      :sede-inicial="sedeInicial"
      :orden-sugerida="ordenSugerida"
      :puede-ir-a-evento="verEventos"
      :headers="headers"
      :fetcher="fetcher"
      :compacto="compactoEfectivo"
      :class="compactoEfectivo ? '' : 'w-full'"
      @registrada="emit('registrada', $event)"
      @error="emit('error', $event)"
      @ir-a-evento="irAEvento"
    >
      <template #icono>
        <MessagesSquare class="size-4" aria-hidden="true" />
      </template>
    </RegistrarPqr>
  </div>
</template>
