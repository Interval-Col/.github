<script setup lang="ts" generic="T = any">
// SearchableSelect — the Pháros type-to-filter dropdown primitive (RFC 0008
// component library). Built on reka-ui's Combobox primitives. Two modes:
//   • static  — pass `items`; reka-ui filters them as you type.
//   • async   — pass `searchFn`; results are fetched (debounced) and reka-ui's
//               own filter is disabled (`ignoreFilter`). The search follows the
//               Pháros search-states contract (design-studio
//               `docs/busqueda/contrato-de-estados.md`):
//                 – a failed search says so; it is never shown as "no results";
//                 – the LAST query wins: an older, slower answer never replaces a
//                   newer one, and the previous request is aborted (`signal`);
//                 – the server may say there are more matches than it returned
//                   (`{ items, more: true }`) → a "refine" footer, never a silent cap;
//                 – with `minChars` > 0, until that much is typed it says what to do
//                   (`promptText`) and asks nothing. `minChars` 0 (default) keeps the
//                   original behaviour: opening the list searches with an empty query.
//               The query is what the PERSON typed (native `input` events); reka's own
//               search-term resets on open/close/select never trigger a search.
// `leadingOption` shows one option first (e.g. «Todos»). In async mode it stays pinned
// above the results and the first RESULT is highlighted, so type + Enter picks the match;
// in static mode it is filtered like any other item.
// Empty / null `modelValue` is a first-class "nothing selected" state — there is
// NO empty-string sentinel (the finance-lch NONE_* pain this primitive removes).
import type { AcceptableValue } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { Check, ChevronsUpDown, Loader2, Search } from 'lucide-vue-next'
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxLabel,
  ComboboxPortal,
  ComboboxRoot,
  ComboboxTrigger,
  ComboboxViewport,
} from 'reka-ui'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  /** Selected value (the item itself). `null` = nothing selected. */
  modelValue?: T | null
  /** Id for the text field, so a `<label for>` reaches it. */
  id?: string
  /** Static options — reka-ui filters these client-side as you type. */
  items?: T[]
  /**
   * Async/remote search. When set, results come from here (debounced) and the built-in filter is off.
   * Return the items, or `{ items, more }` when the server capped the answer. Honour `signal`:
   * the previous request is aborted when a newer query starts.
   */
  searchFn?: (query: string, signal: AbortSignal) => Promise<T[] | SearchPage<T>>
  /** An option always shown first (e.g. «Todos»). Selecting it sets it as the model value. */
  leadingOption?: T
  /** For object items: the property to render as the label. */
  labelKey?: string
  /** For object items: the property that identifies a value (used for equality). */
  valueKey?: string
  /** Group items under headings. */
  groupBy?: (item: T) => string
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  /** Async: characters needed before searching. 0 = also search on open with an empty query. */
  minChars?: number
  /** Async: shown while fewer than `minChars` characters are typed. */
  promptText?: string
  /** Async: shown when the search failed (never the empty text). */
  searchErrorText?: string
  /** Async: shown under the results when the server says there are more. */
  moreText?: string
  disabled?: boolean
  required?: boolean
  /** `true` or a message → error styling (+ the message if a string). */
  error?: boolean | string
  /** reka-ui equality key for object values. Defaults to `valueKey` for object items. */
  by?: string
  debounceMs?: number
  class?: HTMLAttributes['class']
}>(), {
  modelValue: null,
  items: () => [],
  labelKey: 'label',
  valueKey: 'value',
  placeholder: 'Seleccionar…',
  emptyText: 'Sin resultados',
  promptText: 'Escribe para buscar.',
  searchErrorText: 'No pudimos buscar en este momento. Vuelve a intentarlo.',
  moreText: 'Hay más coincidencias: escribe más para afinar.',
  debounceMs: 300,
  minChars: 0,
})

const emit = defineEmits<{ 'update:modelValue': [value: T | null] }>()

const isAsync = computed(() => typeof props.searchFn === 'function')
const asyncItems = ref<T[]>([]) as { value: T[] }
const loading = ref(false)
const searchFailed = ref(false)
const more = ref(false)
const queried = ref(false)
// Each query gets a turn; only the latest one may write the results.
let turn = 0
let inFlight: AbortController | null = null
const open = ref(false)
const root = ref<{ highlightItem?: (value: AcceptableValue) => void } | null>(null)

const sourceItems = computed<T[]>(() => (isAsync.value ? asyncItems.value : props.items))

const asRecord = (v: unknown): Record<string, unknown> | null =>
  (typeof v === 'object' && v !== null) ? (v as Record<string, unknown>) : null
const labelOf = (item: T | null | undefined): string => {
  if (item == null) return ''
  const r = asRecord(item)
  return r ? String(r[props.labelKey] ?? '') : String(item)
}
const keyOf = (item: T, idx: number): string | number => {
  const r = asRecord(item)
  return r ? String(r[props.valueKey] ?? r[props.labelKey] ?? idx) : String(item)
}

// Default equality: by `valueKey` when items are objects, else reference/value equality.
const equality = computed(() =>
  props.by ?? (asRecord(sourceItems.value[0] ?? props.leadingOption) ? props.valueKey : undefined))

// Grouped view (order-preserving). Null when no groupBy.
const groups = computed(() => {
  if (!props.groupBy) return null
  const out: { heading: string, items: T[] }[] = []
  const index = new Map<string, number>()
  for (const item of sourceItems.value) {
    const heading = props.groupBy(item)
    let at = index.get(heading)
    if (at === undefined) { at = out.length; index.set(heading, at); out.push({ heading, items: [] }) }
    out[at]!.items.push(item)
  }
  return out
})

const runSearch = useDebounceFn(async (query: string, mine: number) => {
  if (!props.searchFn || mine !== turn) return
  const controller = new AbortController()
  inFlight = controller
  try {
    const answer = await props.searchFn(query, controller.signal)
    if (mine !== turn) return
    const page = Array.isArray(answer) ? { items: answer, more: false } : answer
    const items = Array.isArray(page?.items) ? page.items : []
    asyncItems.value = items
    more.value = !!page?.more
    searchFailed.value = false
    // Highlight the first RESULT (not the pinned option), so Enter picks the match.
    if (items.length) {
      await nextTick()
      if (mine === turn) root.value?.highlightItem?.(items[0] as AcceptableValue)
    }
  }
  catch {
    if (mine !== turn) return
    asyncItems.value = []
    more.value = false
    searchFailed.value = true
  }
  finally {
    if (mine === turn) loading.value = false
  }
}, () => props.debounceMs)

function resetAsync() {
  inFlight?.abort()
  inFlight = null
  queried.value = false
  loading.value = false
  searchFailed.value = false
  more.value = false
  asyncItems.value = []
}

function search(query: string) {
  if (!isAsync.value) return
  const mine = ++turn
  inFlight?.abort() // the previous answer is stale from this keystroke on
  inFlight = null
  if (query.trim().length < props.minChars) {
    resetAsync() // not enough typed: no request, back to the prompt
    return
  }
  queried.value = true
  loading.value = true // «Buscando…» during the debounce too: never «sin resultados» before asking
  searchFailed.value = false
  void runSearch(query, mine)
}

// Only what the person types is a query (native input events). reka also rewrites the search
// term on open/close/select (echoing the chosen label); those must not search.
// Typing into a CLOSED field also opens it (reka opens on that same input event), and the
// open watcher runs after this handler: it must not replace the typed query with an empty one.
let typedSinceOpen = false
function onInput(e: Event) {
  selectOnClick = false
  typedSinceOpen = true
  search((e.target as HTMLInputElement).value)
}

// Closing forgets the last query (reka clears the field back to the chosen label). Opening
// with minChars 0 = the original behaviour: search with an empty query.
watch(open, (isOpen) => {
  if (!isAsync.value) return
  if (!isOpen) {
    turn++
    typedSinceOpen = false
    resetAsync()
  }
  else if (props.minChars === 0 && !typedSinceOpen) {
    search('')
  }
})

onBeforeUnmount(() => {
  turn++
  inFlight?.abort()
})

// Focusing the field selects what it shows (the chosen option's label), so typing REPLACES it
// instead of appending to it — «Todos» + «gluc» used to search «Todosgluc». Selection happens
// synchronously, never in a later frame that could swallow text typed meanwhile. A mouse focus
// is followed by a click that would drop the selection, so that first click selects again,
// unless the person already typed or left the field.
let selectOnClick = false
function onFocus(e: FocusEvent) {
  ;(e.target as HTMLInputElement | null)?.select()
  selectOnClick = true
}
function onInputClick(e: MouseEvent) {
  if (!selectOnClick) return
  selectOnClick = false
  const input = e.target as HTMLInputElement | null
  if (!input) return
  input.select()
  // Opening re-focuses the field a tick later (reka), and WebKit collapses the selection there.
  // Select again after that, but ONLY while the field still shows what it showed on click: once
  // a key has been typed the value differs and nothing is selected over the person's text.
  const shown = input.value
  const again = () => {
    if (document.activeElement === input && input.value === shown) input.select()
  }
  void nextTick(again)
  setTimeout(again, 0)
  requestAnimationFrame(again)
}

const showPrompt = computed(() => isAsync.value && props.minChars > 0 && !queried.value && !loading.value)
const showAsyncEmpty = computed(() =>
  isAsync.value && queried.value && !loading.value && !searchFailed.value && asyncItems.value.length === 0)

// One live region, outside the listbox, always mounted: what screen readers hear.
const liveMessage = computed(() => {
  if (!isAsync.value || !open.value) return ''
  if (loading.value) return 'Buscando…'
  if (searchFailed.value) return props.searchErrorText
  if (showAsyncEmpty.value) return props.emptyText
  if (showPrompt.value) return props.promptText
  return more.value ? props.moreText : ''
})

const hasError = computed(() => props.error === true || typeof props.error === 'string')
const errorMessage = computed(() => (typeof props.error === 'string' ? props.error : ''))

const model = computed<AcceptableValue>({
  get: () => (props.modelValue ?? null) as AcceptableValue,
  // reka toggles: picking the option that is already chosen emits nothing-selected. In a single
  // select that would silently clear the choice (e.g. type its code again + Enter), so ignore it.
  set: (v) => {
    if (v == null && props.modelValue != null) return
    emit('update:modelValue', (v ?? null) as T | null)
  },
})
</script>

<template>
  <div :class="cn('w-full', props.class)">
    <ComboboxRoot
      ref="root"
      v-model="model"
      v-model:open="open"
      :by="equality"
      :ignore-filter="isAsync"
      :disabled="disabled"
      :open-on-click="isAsync"
      reset-search-term-on-blur
      class="relative w-full"
    >
      <ComboboxAnchor
        :class="cn(
          'flex h-9 w-full items-center gap-2 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors',
          'focus-within:ring-1 focus-within:ring-ring focus-within:border-ring',
          hasError && 'border-destructive focus-within:ring-destructive',
          disabled && 'cursor-not-allowed opacity-50',
        )"
      >
        <Search class="size-4 shrink-0 opacity-50" />
        <ComboboxInput
          :id="id"
          :display-value="(v) => labelOf(v as T)"
          :placeholder="searchPlaceholder ?? placeholder"
          :aria-required="required || undefined"
          :aria-invalid="hasError || undefined"
          autocomplete="off"
          class="flex-1 bg-transparent outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed"
          @input="onInput"
          @focus="onFocus"
          @blur="selectOnClick = false"
          @click="onInputClick"
        />
        <Loader2 v-if="loading" class="size-4 shrink-0 animate-spin opacity-50" />
        <ComboboxTrigger class="shrink-0 opacity-50 hover:opacity-100">
          <ChevronsUpDown class="size-4" />
        </ComboboxTrigger>
      </ComboboxAnchor>

      <ComboboxPortal>
        <ComboboxContent
          position="popper"
          :side-offset="4"
          :class="cn(
            'group/combobox-content z-50 max-h-72 w-[var(--reka-combobox-trigger-width)] min-w-36 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-md',
            'data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0',
          )"
        >
          <ComboboxViewport class="max-h-72 overflow-y-auto p-1 scroll-py-1">
            <!-- loading (async) -->
            <div v-if="loading" class="flex items-center justify-center gap-2 py-3 text-sm text-muted-foreground">
              <Loader2 class="size-4 animate-spin" /> Buscando…
            </div>

            <!-- async: before typing, failure, no results (never confused) -->
            <p v-if="showPrompt" class="py-3 text-center text-sm text-muted-foreground">{{ promptText }}</p>
            <p v-else-if="searchFailed" class="py-3 text-center text-sm text-destructive">
              {{ searchErrorText }}
            </p>
            <p v-else-if="showAsyncEmpty" class="py-3 text-center text-sm text-muted-foreground">
              <slot name="empty">{{ emptyText }}</slot>
            </p>

            <!-- pinned option -->
            <ComboboxItem
              v-if="leadingOption != null"
              :value="leadingOption as AcceptableValue"
              :text-value="labelOf(leadingOption)"
              :class="itemClass"
            >
              <slot name="item" :item="leadingOption">{{ labelOf(leadingOption) }}</slot>
              <ComboboxItemIndicator class="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
                <Check class="size-4" />
              </ComboboxItemIndicator>
            </ComboboxItem>

            <!-- empty (static) -->
            <ComboboxEmpty
              v-if="!isAsync"
              class="hidden w-full justify-center py-3 text-center text-sm text-muted-foreground group-data-empty/combobox-content:flex"
            >
              <slot name="empty">{{ emptyText }}</slot>
            </ComboboxEmpty>

            <!-- grouped -->
            <template v-if="groups">
              <ComboboxGroup v-for="g in groups" :key="g.heading" class="overflow-hidden text-foreground">
                <ComboboxLabel class="px-2 py-1.5 text-xs text-muted-foreground">{{ g.heading }}</ComboboxLabel>
                <ComboboxItem
                  v-for="(item, i) in g.items"
                  :key="keyOf(item, i)"
                  :value="item as AcceptableValue"
                  :text-value="labelOf(item)"
                  :class="itemClass"
                >
                  <slot name="item" :item="item">{{ labelOf(item) }}</slot>
                  <ComboboxItemIndicator class="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
                    <Check class="size-4" />
                  </ComboboxItemIndicator>
                </ComboboxItem>
              </ComboboxGroup>
            </template>

            <!-- flat -->
            <template v-else>
              <ComboboxItem
                v-for="(item, i) in sourceItems"
                :key="keyOf(item, i)"
                :value="item as AcceptableValue"
                :text-value="labelOf(item)"
                :class="itemClass"
              >
                <slot name="item" :item="item">{{ labelOf(item) }}</slot>
                <ComboboxItemIndicator class="pointer-events-none absolute right-2 flex size-4 items-center justify-center">
                  <Check class="size-4" />
                </ComboboxItemIndicator>
              </ComboboxItem>
            </template>

            <p v-if="isAsync && more && !loading" class="px-2 py-1.5 text-xs text-muted-foreground">{{ moreText }}</p>
          </ComboboxViewport>
        </ComboboxContent>
      </ComboboxPortal>
    </ComboboxRoot>

    <span class="sr-only" role="status" aria-live="polite">{{ liveMessage }}</span>
    <p v-if="errorMessage" class="mt-1 text-xs text-destructive">{{ errorMessage }}</p>
  </div>
</template>

<script lang="ts">
/** What an async `searchFn` may return when the server capped the answer. */
export interface SearchPage<T> {
  items: T[]
  /** The server has more matches than it returned. */
  more?: boolean
}

// item row classes, shared by the grouped + flat branches
const itemClass
  = 'relative flex w-full cursor-default select-none items-center gap-2 rounded-md py-1.5 pr-8 pl-2 text-sm outline-hidden data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50'
</script>
