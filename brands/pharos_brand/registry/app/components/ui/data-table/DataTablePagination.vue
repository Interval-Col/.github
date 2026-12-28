<script setup lang="ts">
// DataTablePagination — offset/limit pagination companion for DataTable:
// rows-per-page selector + es-CO range label + prev/next. The parent owns the
// fetch: listen to update:offset / update:limit and refetch (reset to page 1
// on a limit change — the emitted offset contract is "ask for this offset").
import type { HTMLAttributes } from 'vue'
import { computed } from 'vue'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const props = withDefaults(defineProps<{
  total: number
  offset: number
  limit: number
  loading?: boolean
  pageSizes?: number[]
  class?: HTMLAttributes['class']
}>(), {
  pageSizes: () => [20, 50, 100],
})

const emit = defineEmits<{
  'update:offset': [offset: number]
  'update:limit': [limit: number]
}>()

const nf = new Intl.NumberFormat('es-CO')

const page = computed(() => Math.floor(props.offset / props.limit) + 1)
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.limit)))

const rangeLabel = computed(() => {
  if (props.total === 0) return '0 filas'
  const from = props.offset + 1
  const to = Math.min(props.offset + props.limit, props.total)
  return `${nf.format(from)}–${nf.format(to)} de ${nf.format(props.total)}`
})

const sizeModel = computed({
  get: () => String(props.limit),
  set: (v: string) => emit('update:limit', Number(v)),
})
</script>

<template>
  <div :class="cn('flex flex-wrap items-center justify-end gap-x-4 gap-y-2', props.class)">
    <label class="flex items-center gap-2 text-xs text-muted-foreground">
      Filas por página
      <Select v-model="sizeModel">
        <SelectTrigger size="sm" class="w-20">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem v-for="n in pageSizes" :key="n" :value="String(n)">
            {{ n }}
          </SelectItem>
        </SelectContent>
      </Select>
    </label>
    <span class="text-xs text-muted-foreground">
      {{ rangeLabel }} · página {{ page }} de {{ pages }}
    </span>
    <div class="flex items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        :disabled="offset === 0 || loading"
        @click="emit('update:offset', Math.max(0, offset - limit))"
      >
        Anterior
      </Button>
      <Button
        size="sm"
        variant="outline"
        :disabled="offset + limit >= total || loading"
        @click="emit('update:offset', offset + limit)"
      >
        Siguiente
      </Button>
    </div>
  </div>
</template>
