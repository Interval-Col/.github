<script setup lang="ts" generic="T">
// DataTable — the Pháros data-table primitive, piloted in finance-lch as a
// candidate for the RFC 0008 registry. Distilled from the ingresos table:
// column-def driven over the shadcn Table primitives, owning the patterns the
// org keeps re-implementing:
//   • ONE scroll container with a sticky header — including the shadcn
//     neutralization ([&>div]:overflow-visible): shadcn's <Table> wraps the
//     table in its own overflow-x-auto div, which would become the sticky
//     containing block and break `sticky top-0`. Bound the height via `class`
//     (e.g. max-h-96) or the header has nothing to stick against.
//   • sortable columns (client-side; set external-sort and listen to
//     update:sort when the server owns ordering), nulls always last
//   • es-CO numeric conventions: numeric/money right-aligned font-mono,
//     money emphasized in text-primary
//   • explicit loading (skeleton first load, dimmed refresh) and empty states;
//     optional sticky totals #footer
//   • resizable columns, cells that truncate and open, and rows that expand
//     into their own detail — added for the reportador, where the user picks
//     the columns and the table cannot know in advance what will fit
import type { HTMLAttributes } from 'vue'
import { computed, ref } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { buildSegments, type Segment } from './segments'
import type { ColumnWidths, DataTableColumn, DataTableGroup, SortState } from './types'

const props = withDefaults(defineProps<{
  columns: DataTableColumn<T>[]
  rows: T[]
  /** Stable row identity — used for :key and selection. */
  rowKey: (row: T, index: number) => string | number
  loading?: boolean
  emptyText?: string
  /** v-model:sort; null = source order. */
  sort?: SortState | null
  /** The parent owns ordering (e.g. server-side): render rows as given. */
  externalSort?: boolean
  /** Sticky header (needs a bounded height via `class`). */
  stickyHeader?: boolean
  /** rowKey of the highlighted row (bg-muted). */
  selectedKey?: string | number | null
  rowClass?: (row: T) => string
  /** Row height. Mirrors the app-shell's own density setting so a compact
   *  shell does not sit above a roomy table. `media` is what every existing
   *  caller renders today, so the default changes nothing. */
  density?: 'amplia' | 'media' | 'compacta'
  /** Drag the edge of a header to set a column's width. v-model:widths. */
  resizable?: boolean
  widths?: ColumnWidths
  /** Rows this predicate accepts get a chevron and the #expanded slot. */
  expandable?: (row: T) => boolean
  /** v-model:expandedKeys */
  expandedKeys?: (string | number)[]
  /**
   * Collapsible header rows, interleaved with their member rows inside the
   * same grid — not a summary rendered beside the table. Requires
   * `rowGroupKey`; a row whose key matches no group's `key` is dropped
   * (there is nowhere to render it, same as a stale cached row).
   */
  groups?: DataTableGroup[]
  rowGroupKey?: (row: T) => string
  /** v-model:collapsedGroups — a group's rows render unless its key is in
   * this list. Clicking a header toggles membership; it never filters. */
  collapsedGroups?: string[]
  class?: HTMLAttributes['class']
}>(), {
  emptyText: 'Sin datos.',
  stickyHeader: true,
  sort: null,
  selectedKey: null,
  widths: () => ({}),
  expandedKeys: () => [],
  density: 'media',
  collapsedGroups: () => [],
})

const DENSITY_PADDING = {
  amplia: 'py-3',
  media: 'py-2',
  compacta: 'py-1 text-[13px]',
} as const

const densityClass = computed(() => DENSITY_PADDING[props.density])

const emit = defineEmits<{
  'update:sort': [value: SortState | null]
  'update:widths': [value: ColumnWidths]
  'update:expandedKeys': [value: (string | number)[]]
  'update:collapsedGroups': [value: string[]]
  'row-click': [row: T]
}>()

const valueOf = (row: T, col: DataTableColumn<T>): unknown =>
  col.accessor ? col.accessor(row) : (row as Record<string, unknown>)[col.key]

function displayValue(row: T, col: DataTableColumn<T>): string {
  const v = valueOf(row, col)
  if (col.format) return col.format(v, row)
  return v == null || v === '' ? '—' : String(v)
}

const sortedRows = computed<T[]>(() => {
  const s = props.sort
  if (!s || props.externalSort) return props.rows
  const col = props.columns.find(c => c.key === s.key)
  if (!col) return props.rows
  const dir = s.dir === 'asc' ? 1 : -1
  return [...props.rows].sort((a, b) => {
    const va = valueOf(a, col)
    const vb = valueOf(b, col)
    if (va == null && vb == null) return 0
    if (va == null) return 1 // nulls last, regardless of direction
    if (vb == null) return -1
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir
    return String(va).localeCompare(String(vb), 'es', { numeric: true }) * dir
  })
})

function toggleSort(col: DataTableColumn<T>) {
  if (!col.sortable) return
  const cur = props.sort
  emit('update:sort', cur?.key === col.key
    ? { key: col.key, dir: cur.dir === 'asc' ? 'desc' : 'asc' }
    : { key: col.key, dir: 'desc' })
}

function sortGlyph(col: DataTableColumn<T>): string {
  if (props.sort?.key !== col.key) return '⇅'
  return props.sort.dir === 'asc' ? '▲' : '▼'
}

function ariaSort(col: DataTableColumn<T>): 'ascending' | 'descending' | 'none' | undefined {
  if (!col.sortable) return undefined
  if (props.sort?.key !== col.key) return 'none'
  return props.sort.dir === 'asc' ? 'ascending' : 'descending'
}

const alignClass = (col: DataTableColumn<T>): string => {
  const align = col.align ?? ((col.numeric || col.money) ? 'right' : 'left')
  // Explicit `text-left`: a bare <th> centres by default, and this table must not depend on the app's primitives.
  return align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
}

// The table carries its own spacing and rules. Apps ship `ui/table` primitives that are either shadcn's
// (padded) or bare on purpose; passing the base here looks the same with both, since cn() merges duplicates.
const CELL_X = 'px-3'
const cellBase = (col: DataTableColumn<T>): string => cn(
  CELL_X,
  alignClass(col),
  (col.numeric || col.money) && 'font-mono',
  col.numeric && !col.money && 'font-medium text-foreground',
  col.money && 'font-semibold text-primary',
)

const isSelected = (row: T, i: number): boolean =>
  props.selectedKey != null && props.rowKey(row, i) === props.selectedKey

// ── resizing ────────────────────────────────────────────────────────────────
// Below this a column is a sliver with an unreadable header, which is a worse
// outcome than a scrollbar.
const MIN_WIDTH = 72
const drag = ref<{ key: string, startX: number, startWidth: number } | null>(null)

const widthOf = (col: DataTableColumn<T>): number | undefined =>
  props.widths[col.key] ?? col.width

function startResize(event: PointerEvent, col: DataTableColumn<T>) {
  const th = (event.target as HTMLElement).closest('th')
  drag.value = {
    key: col.key,
    startX: event.clientX,
    startWidth: widthOf(col) ?? th?.getBoundingClientRect().width ?? MIN_WIDTH,
  }
  ;(event.target as HTMLElement).setPointerCapture(event.pointerId)
  event.preventDefault()
}

function onResize(event: PointerEvent) {
  if (!drag.value) return
  const next = Math.max(MIN_WIDTH, Math.round(drag.value.startWidth + event.clientX - drag.value.startX))
  emit('update:widths', { ...props.widths, [drag.value.key]: next })
}

function endResize() {
  drag.value = null
}

// Keyboard equivalent of the drag: a pointer-only affordance fails WCAG 2.1.1
// and is unusable on a trackpad in a hurry.
function nudge(col: DataTableColumn<T>, delta: number) {
  const current = widthOf(col) ?? 160
  emit('update:widths', { ...props.widths, [col.key]: Math.max(MIN_WIDTH, current + delta) })
}

// ── expanding ───────────────────────────────────────────────────────────────
const expanded = computed(() => new Set(props.expandedKeys))
const hasExpansion = computed(() => Boolean(props.expandable))

function toggleExpanded(key: string | number) {
  const next = new Set(expanded.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  emit('update:expandedKeys', [...next])
}

const columnCount = computed(() => props.columns.length + (hasExpansion.value ? 1 : 0))

// ── grouping ────────────────────────────────────────────────────────────────
// Always rendered through `segments`, grouped or not — a single row-rendering
// block, rather than one copy for the flat case and a second one for the
// grouped case that quietly drifts from it. The partitioning itself lives in
// `segments.ts`, pure and unit-tested without mounting this component.
const segments = computed<Segment<T>[]>(() =>
  buildSegments(sortedRows.value, props.groups, props.rowGroupKey, props.collapsedGroups),
)

function toggleGroup(key: string) {
  const next = new Set(props.collapsedGroups)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  emit('update:collapsedGroups', [...next])
}

function segmentKey(segment: Segment<T>): string | number {
  return segment.type === 'group'
    ? `__group__${segment.group.key}`
    : props.rowKey(segment.row, segment.index)
}

/** Largest value per bar column, over the rows on screen. */
const barMax = computed(() => {
  const max: Record<string, number> = {}
  for (const col of props.columns) {
    if (!col.bar) continue
    max[col.key] = props.rows.reduce((top, row) => {
      const n = Number(valueOf(row, col))
      return Number.isFinite(n) && n > top ? n : top
    }, 0)
  }
  return max
})

function barWidth(row: T, col: DataTableColumn<T>): string {
  const top = barMax.value[col.key] ?? 0
  const n = Number(valueOf(row, col))
  if (!top || !Number.isFinite(n) || n <= 0) return '0%'
  return `${Math.max((n / top) * 100, 2)}%`
}

// Which cells are currently opened past their truncation, keyed row+column so
// opening one long note does not open every long note in the table.
const opened = ref(new Set<string>())
const cellId = (key: string | number, col: string) => `${key}::${col}`

function toggleCell(key: string | number, col: DataTableColumn<T>) {
  if (!col.truncate) return
  const id = cellId(key, col.key)
  const next = new Set(opened.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  opened.value = next
}
</script>

<template>
  <div
    :class="cn('overflow-auto rounded-md border border-border [&>div]:overflow-visible', props.class)"
    @pointermove="onResize"
    @pointerup="endResize"
    @pointercancel="endResize"
  >
    <Table class="w-full caption-bottom border-collapse text-sm">
      <TableHeader>
        <TableRow class="border-b-2 border-primary bg-muted hover:bg-muted">
          <TableHead
            v-if="hasExpansion"
            :class="cn('w-8 px-2', stickyHeader && 'sticky top-0 z-10 bg-muted')"
          >
            <span class="sr-only">Detalle</span>
          </TableHead>
          <TableHead
            v-for="col in columns"
            :key="col.key"
            :aria-sort="ariaSort(col)"
            :style="widthOf(col) ? { width: `${widthOf(col)}px`, minWidth: `${widthOf(col)}px` } : undefined"
            :class="cn(
              'relative h-10 px-3 align-middle whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-foreground',
              stickyHeader && 'sticky top-0 z-10 bg-muted',
              alignClass(col),
              col.headClass,
            )"
          >
            <button
              v-if="col.sortable"
              type="button"
              class="cursor-pointer select-none uppercase tracking-wide hover:text-primary"
              @click="toggleSort(col)"
              @keydown.left.shift.prevent="nudge(col, -16)"
              @keydown.right.shift.prevent="nudge(col, 16)"
            >
              {{ col.label }}
              <span class="ml-0.5 text-xs opacity-60">{{ sortGlyph(col) }}</span>
            </button>
            <template v-else>{{ col.label }}</template>
            <span v-if="col.hint" class="block text-[10px] font-normal normal-case tracking-normal text-muted-foreground">
              {{ col.hint }}
            </span>

            <span
              v-if="resizable"
              role="separator"
              aria-orientation="vertical"
              :aria-label="`Ancho de ${col.label}`"
              tabindex="0"
              class="absolute inset-y-0 right-0 w-1.5 cursor-col-resize touch-none select-none hover:bg-primary/40 focus-visible:bg-primary focus-visible:outline-none"
              @pointerdown="startResize($event, col)"
              @keydown.left.prevent="nudge(col, -16)"
              @keydown.right.prevent="nudge(col, 16)"
            />
          </TableHead>
        </TableRow>
      </TableHeader>

      <TableBody
        :aria-busy="loading || undefined"
        :class="loading && rows.length > 0 ? 'opacity-60 transition-opacity' : ''"
      >
        <!-- first load: skeleton rows -->
        <template v-if="loading && rows.length === 0">
          <TableRow v-for="i in 5" :key="`skeleton-${i}`" class="border-b border-border">
            <TableCell v-for="n in columnCount" :key="n" class="px-3 py-2">
              <Skeleton class="h-4 w-full" />
            </TableCell>
          </TableRow>
        </template>

        <TableEmpty v-else-if="sortedRows.length === 0" :colspan="columnCount">
          <slot name="empty">{{ emptyText }}</slot>
        </TableEmpty>

        <template v-else>
          <template v-for="segment in segments" :key="segmentKey(segment)">
            <TableRow
              v-if="segment.type === 'group'"
              class="cursor-pointer border-b border-border bg-muted/60 hover:bg-muted"
              @click="toggleGroup(segment.group.key)"
            >
              <TableCell v-if="hasExpansion" class="w-8 px-2" />
              <TableCell :colspan="columns.length" class="px-3 py-1.5">
                <div class="flex items-center gap-2">
                  <ChevronRight
                    :size="14"
                    :stroke-width="1.5"
                    :class="cn('shrink-0 transition-transform text-muted-foreground', !segment.collapsed && 'rotate-90')"
                  />
                  <slot name="groupHeader" :group="segment.group" :collapsed="segment.collapsed">
                    <span class="text-xs font-medium">{{ segment.group.label }}</span>
                    <span class="font-data text-xs tabular-nums text-muted-foreground">
                      {{ segment.group.count }}
                    </span>
                  </slot>
                </div>
              </TableCell>
            </TableRow>

            <template v-else>
              <TableRow
                :class="cn('border-b border-border transition-colors hover:bg-muted/50', isSelected(segment.row, segment.index) && 'bg-muted', rowClass?.(segment.row))"
                @click="emit('row-click', segment.row)"
              >
                <TableCell v-if="hasExpansion" class="w-8 px-2 py-2 align-baseline">
                  <button
                    v-if="expandable?.(segment.row)"
                    type="button"
                    class="rounded p-0.5 text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    :aria-expanded="expanded.has(rowKey(segment.row, segment.index))"
                    :aria-label="expanded.has(rowKey(segment.row, segment.index)) ? 'Cerrar detalle' : 'Ver detalle'"
                    @click.stop="toggleExpanded(rowKey(segment.row, segment.index))"
                  >
                    <ChevronRight
                      :size="16"
                      :stroke-width="1.5"
                      :class="cn('transition-transform', expanded.has(rowKey(segment.row, segment.index)) && 'rotate-90')"
                    />
                  </button>
                </TableCell>

                <TableCell
                  v-for="col in columns"
                  :key="col.key"
                  :style="widthOf(col) ? { width: `${widthOf(col)}px`, maxWidth: `${widthOf(col)}px` } : undefined"
                  :class="cn(cellBase(col), col.cellClass, densityClass, 'align-baseline', col.bar && 'relative')"
                >
                  <!-- A bar column is a number: no truncation machinery, and the
                       value sits above the tint rather than behind it. -->
                  <template v-if="col.bar">
                    <span
                      aria-hidden="true"
                      class="pointer-events-none absolute inset-y-0.5 right-0 rounded-sm bg-primary/15"
                      :style="{ width: barWidth(segment.row, col) }"
                    />
                    <span class="relative">
                      <slot :name="`cell-${col.key}`" :row="segment.row" :value="valueOf(segment.row, col)">
                        {{ displayValue(segment.row, col) }}
                      </slot>
                    </span>
                  </template>
                  <slot v-else :name="`cell-${col.key}`" :row="segment.row" :value="valueOf(segment.row, col)">
                    <button
                      v-if="col.truncate && !opened.has(cellId(rowKey(segment.row, segment.index), col.key))"
                      type="button"
                      class="block w-full truncate text-left hover:text-primary"
                      :title="displayValue(segment.row, col)"
                      @click.stop="toggleCell(rowKey(segment.row, segment.index), col)"
                    >
                      {{ displayValue(segment.row, col) }}
                    </button>
                    <button
                      v-else-if="col.truncate"
                      type="button"
                      class="block w-full whitespace-pre-wrap text-left hover:text-primary"
                      @click.stop="toggleCell(rowKey(segment.row, segment.index), col)"
                    >
                      {{ displayValue(segment.row, col) }}
                    </button>
                    <template v-else>{{ displayValue(segment.row, col) }}</template>
                  </slot>
                </TableCell>
              </TableRow>

              <TableRow
                v-if="hasExpansion && expanded.has(rowKey(segment.row, segment.index))"
                class="bg-muted/40 hover:bg-muted/40"
              >
                <TableCell :colspan="columnCount" class="p-0">
                  <slot name="expanded" :row="segment.row" />
                </TableCell>
              </TableRow>
            </template>
          </template>
        </template>
      </TableBody>

      <TableFooter
        v-if="$slots.footer"
        class="sticky bottom-0 z-10 border-t-2 border-primary bg-card"
      >
        <slot name="footer" />
      </TableFooter>
    </Table>
  </div>
</template>
