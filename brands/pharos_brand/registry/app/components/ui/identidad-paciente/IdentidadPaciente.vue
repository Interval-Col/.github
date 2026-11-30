<script setup lang="ts">
// IdentidadPaciente — la identidad mínima de un paciente, siempre igual en toda pantalla
// (estándar de búsqueda; German, 2026-11-28): nombre · documento (tipo + número) ·
// nacimiento · edad · número de orden cuando aplica. Enmascarada hasta revelar (D20): quien
// la usa pasa `revelado`, que sale del botón del ojo de su pantalla.
//
// Una sola línea que se parte en dos sólo si no cabe. Para tablas, usa las funciones de
// `lib/busqueda/identidad.ts` en celdas propias: mismos textos, mismo orden.
import { computed } from 'vue'
import {
  textoDocumento, textoEdad, textoNacimiento, textoNombre, textoOrden, type IdentidadPaciente,
} from '../../../lib/busqueda/identidad'

const props = withDefaults(defineProps<{
  paciente: IdentidadPaciente
  revelado?: boolean
  /** Número de orden, cuando la pantalla es de una orden. Oculto como el documento: •••+3. */
  orden?: string | null
  /** `fuerte` para el encabezado de una pantalla de paciente; `normal` para filas. */
  tono?: 'fuerte' | 'normal'
}>(), { revelado: false, orden: null, tono: 'normal' })

const partes = computed(() => [
  textoDocumento(props.paciente, props.revelado),
  textoNacimiento(props.paciente, props.revelado),
  textoEdad(props.paciente),
  ...(props.orden ? [textoOrden(props.orden, props.revelado)] : []),
])
</script>

<template>
  <span class="inline-flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5" data-slot="identidad-paciente">
    <span class="font-data" :class="tono === 'fuerte' ? 'text-sm font-semibold' : 'font-medium'">
      {{ textoNombre(paciente, revelado) }}
    </span>
    <span class="text-xs tabular-nums text-muted-foreground">
      <template v-for="(p, i) in partes" :key="i"><span v-if="i" aria-hidden="true"> · </span>{{ p }}</template>
    </span>
  </span>
</template>
