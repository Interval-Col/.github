<script setup lang="ts">
// ReportarEvento — el BOTÓN que abre el formulario de reporte en un panel lateral sobre la
// pantalla actual (Pháros · Organización, plan 2.4; recorrido O3 aprobado en la puerta G8).
//
// Pensado para el pie del sidebar de cualquier app Pháros. El panel lleva el mismo
// `EventoFormulario` que usa Organización: UNA pieza, no una copia por app.
import { computed } from 'vue'
import { MessageSquareWarning } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import EventoFormulario from './EventoFormulario.vue'
import { TEXTOS } from './types'
import type { ErrorDeEventos, ProcesoOpcion, Sede, TipoEvento } from './types'
import type { EventosApi, FetchLike } from '@/lib/eventosApi'

const props = defineProps<{
  apiBase: string
  app: string
  pantalla: string
  procesos: ProcesoOpcion[]
  ordenSugerida?: string | null
  sedeInicial?: Sede | null
  avisoQueja?: string
  headers?: () => Record<string, string>
  fetcher?: FetchLike
  api?: EventosApi
  /** Los tipos que Organización acepta en este ambiente (`GET {apiBase}/eventos/tipos`). Ver README. */
  tiposHabilitados?: TipoEvento[] | null
  /** La app ofrece «Registrar una PQR»: la queja ya no se ofrece como evento. */
  hayPqr?: boolean
  /** Solo el ícono (sidebar colapsado); el nombre queda en `aria-label` y `title`. */
  compacto?: boolean
  class?: string
}>()

const emit = defineEmits<{
  (e: 'reportado', evento: { id: string, consecutivo: string, pendienteDeRevision: boolean }): void
  (e: 'error', error: ErrorDeEventos): void
}>()

/** Abierto o cerrado. La app (o `AccionesGlobales`) puede controlarlo con `v-model:abierto`. */
const abierto = defineModel<boolean>('abierto', { default: false })

// Al formulario le llega todo menos lo que es solo del botón.
const delFormulario = computed(() => {
  const { compacto: _c, class: _k, abierto: _a, abiertoModifiers: _m, ...resto } = props as typeof props & { abierto?: boolean, abiertoModifiers?: Record<string, true> }
  return resto
})
</script>

<template>
  <Sheet v-model:open="abierto">
    <Button
      type="button" variant="outline" :size="compacto ? 'icon-sm' : 'sm'"
      :class="cn(compacto ? '' : 'justify-start gap-2', props.class)"
      :aria-label="compacto ? TEXTOS.reportarBoton : undefined"
      :title="compacto ? TEXTOS.reportarBoton : undefined"
      data-pg-reportar-boton
      @click="abierto = true"
    >
      <slot name="icono"><MessageSquareWarning class="size-4" aria-hidden="true" /></slot>
      <span v-if="!compacto">{{ TEXTOS.reportarBoton }}</span>
    </Button>
    <SheetContent side="right" class="w-full overflow-y-auto p-4 sm:max-w-lg" data-pg-reportar-panel>
      <SheetHeader class="p-0">
        <SheetTitle>{{ TEXTOS.reportarTitulo }}</SheetTitle>
        <SheetDescription>{{ TEXTOS.reportarDescripcion }}</SheetDescription>
      </SheetHeader>
      <!-- El contenido del panel se desmonta al cerrarlo (reka-ui no lo deja montado), así que el formulario vuelve vacío. -->
      <EventoFormulario
        v-bind="delFormulario"
        @reportado="emit('reportado', $event)"
        @error="emit('error', $event)"
        @cancelar="abierto = false"
      />
    </SheetContent>
  </Sheet>
</template>
