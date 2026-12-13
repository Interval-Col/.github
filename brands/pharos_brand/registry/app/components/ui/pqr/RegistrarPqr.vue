<script setup lang="ts">
// RegistrarPqr — el BOTÓN «Registrar una PQR» y el panel lateral que lo abre sobre la pantalla
// actual (plan PQR, 4.1). Mismo patrón que `ReportarEvento`: una pieza, no una copia por app.
//
// Normalmente no se monta suelto: lo monta `AccionesGlobales` (ui/acciones-globales), que decide
// DÓNDE va en el sidebar para todas las apps. Montarlo suelto sirve para una pantalla propia.
import { ref, watch } from 'vue'
import { MessagesSquare } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import PqrFormulario from './PqrFormulario.vue'
import { TEXTOS_PQR } from './types'
import type { ErrorDePqr, MarcaPqr } from './types'
import type { ProcesoOpcion, Sede } from '../eventos/types'
import type { FetchLike } from '@/lib/eventosApi'
import type { PqrApi } from '@/lib/pqrApi'

const props = withDefaults(defineProps<{
  apiBase: string
  app: string
  pantalla: string
  marca: MarcaPqr
  procesos?: ProcesoOpcion[]
  sedeInicial?: Sede | null
  ordenSugerida?: string | null
  puedeIrAEvento?: boolean
  headers?: () => Record<string, string>
  fetcher?: FetchLike
  api?: PqrApi
  /** Solo el ícono (sidebar colapsado); el nombre queda en `aria-label` y `title`. */
  compacto?: boolean
  class?: string
}>(), {
  procesos: () => [],
  sedeInicial: null,
  ordenSugerida: null,
  puedeIrAEvento: false,
  compacto: false,
})

const emit = defineEmits<{
  (e: 'registrada', pqr: { consecutivo: string, recibo: string }): void
  (e: 'ir-a-evento'): void
  (e: 'error', error: ErrorDePqr): void
}>()

/** Abierto o cerrado. La app (o `AccionesGlobales`) puede controlarlo con `v-model:abierto`. */
const abierto = defineModel<boolean>('abierto', { default: false })

// Mientras el formulario tiene datos o muestra el resultado (que se ve UNA sola vez), un clic fuera
// o Esc no cierran el panel: solo la X o los botones del formulario. Así no se pierde nada sin querer.
const ocupado = ref(false)
watch(abierto, (v) => { if (!v) ocupado.value = false })
function retener(ev: Event) {
  if (ocupado.value) ev.preventDefault()
}
</script>

<template>
  <Sheet v-model:open="abierto">
    <Button
      type="button" variant="outline" :size="compacto ? 'icon-sm' : 'sm'"
      :class="cn(compacto ? '' : 'justify-start gap-2', props.class)"
      :aria-label="compacto ? TEXTOS_PQR.boton : undefined"
      :title="compacto ? TEXTOS_PQR.boton : undefined"
      data-pg-pqr-boton
      @click="abierto = true"
    >
      <slot name="icono"><MessagesSquare class="size-4" aria-hidden="true" /></slot>
      <span v-if="!compacto">{{ TEXTOS_PQR.boton }}</span>
    </Button>
    <SheetContent
      side="right" class="w-full overflow-y-auto p-4 sm:max-w-lg" data-pg-pqr-panel
      @interact-outside="retener" @escape-key-down="retener"
    >
      <SheetHeader class="p-0">
        <SheetTitle>{{ TEXTOS_PQR.titulo }}</SheetTitle>
        <SheetDescription>{{ TEXTOS_PQR.descripcion }}</SheetDescription>
      </SheetHeader>
      <!-- El contenido del panel se desmonta al cerrarlo, así que el formulario vuelve vacío. -->
      <PqrFormulario
        :api-base="apiBase"
        :app="app"
        :pantalla="pantalla"
        :marca="marca"
        :procesos="procesos"
        :sede-inicial="sedeInicial"
        :orden-sugerida="ordenSugerida"
        :puede-ir-a-evento="puedeIrAEvento"
        :headers="headers"
        :fetcher="fetcher"
        :api="api"
        @registrada="emit('registrada', $event)"
        @error="emit('error', $event)"
        @ocupado="ocupado = $event"
        @cancelar="abierto = false"
        @ir-a-evento="abierto = false; emit('ir-a-evento')"
      />
    </SheetContent>
  </Sheet>
</template>
