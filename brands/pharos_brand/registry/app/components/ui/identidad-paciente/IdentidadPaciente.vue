<script setup lang="ts">
// IdentidadPaciente — la identidad mínima de un paciente, siempre igual en toda pantalla
// (estándar de búsqueda; German, 2026-11-28): nombre · documento (tipo + número) ·
// nacimiento · edad · número de orden cuando aplica. Enmascarada hasta revelar (D20): quien
// la usa pasa `revelado`, que sale del botón del ojo de su pantalla, o `clave` (el dueño del
// dato): con `provideRevelado` en la página, la pieza se tapa y se revela sola con un clic.
//
// Una sola línea que se parte en dos sólo si no cabe. Para tablas, usa las funciones de
// `lib/busqueda/identidad.ts` en celdas propias: mismos textos, mismo orden.
import { computed } from 'vue'
import { useRevelado } from '../../../composables/useRevelado'
import {
  textoDocumento, textoEdad, textoNacimiento, textoNombre, textoOrden, type IdentidadPaciente,
} from '../../../lib/busqueda/identidad'

const props = withDefaults(defineProps<{
  paciente: IdentidadPaciente
  /** Explícito, gana sobre `clave`. Sin él y sin contexto, la identidad va tapada. */
  revelado?: boolean
  /** El dueño del dato en el contexto de `provideRevelado`. Nunca llega al DOM: va su token. */
  clave?: string | null
  /** Número de orden, cuando la pantalla es de una orden. Oculto como el documento: •••+3. */
  orden?: string | null
  /** `fuerte` para el encabezado de una pantalla de paciente; `normal` para filas. */
  tono?: 'fuerte' | 'normal'
}>(), { revelado: undefined, clave: null, orden: null, tono: 'normal' })

const contexto = useRevelado()
const visible = computed(() => props.revelado ?? contexto?.isRevealed(props.clave) ?? false)
const token = computed(() => (contexto && props.clave ? contexto.tokenFor(props.clave) : undefined))

const partes = computed(() => [
  textoDocumento(props.paciente, visible.value),
  textoNacimiento(props.paciente, visible.value),
  textoEdad(props.paciente),
  ...(props.orden ? [textoOrden(props.orden, visible.value)] : []),
])
</script>

<template>
  <span class="inline-flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5" data-slot="identidad-paciente" :data-revelar="token">
    <span class="font-data" :class="tono === 'fuerte' ? 'text-sm font-semibold' : 'font-medium'">
      {{ textoNombre(paciente, visible) }}
    </span>
    <span class="text-xs tabular-nums text-muted-foreground">
      <template v-for="(p, i) in partes" :key="i"><span v-if="i" aria-hidden="true"> · </span>{{ p }}</template>
    </span>
  </span>
</template>
