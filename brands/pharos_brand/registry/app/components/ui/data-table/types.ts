export type SortDir = 'asc' | 'desc'

export interface SortState {
  key: string
  dir: SortDir
}

export interface DataTableColumn<Row = unknown> {
  /** Column id — also the accessor (row[key]) and the `#cell-<key>` slot name. */
  key: string
  label: string
  /** Defaults to 'right' for numeric/money columns, 'left' otherwise. */
  align?: 'left' | 'center' | 'right'
  /** Count-like value: right-aligned, font-mono. */
  numeric?: boolean
  /** Money value: numeric + emphasized (font-semibold text-primary). */
  money?: boolean
  sortable?: boolean
  /** Value used for sorting and default rendering; defaults to row[key]. */
  accessor?: (row: Row) => unknown
  /** Cell text (applied after accessor). Without it, null/'' render as '—'. */
  format?: (value: unknown, row: Row) => string
  headClass?: string
  cellClass?: string
  /** Cap the cell and reveal the full value on click. For long free text. */
  truncate?: boolean
  /** Width in px when the table is `resizable`; the user can override it. */
  width?: number
  /** Rendered as a caption under the header label. */
  hint?: string
  /**
   * Draw a proportional bar behind the number, scaled to the largest value in
   * this column across the rendered rows. For ranking columns: a list ordered
   * by size does not look ordered until something has a length.
   */
  bar?: boolean
}

/** Per-column widths in px, keyed by column id. */
export type ColumnWidths = Record<string, number>

/**
 * A collapsible header row inside the table — rows grouped *in* the grid,
 * not summarised beside it. The caller derives `rowGroupKey` from the same
 * value the groups were built from (e.g. `row => row[groupBy]`); the money
 * formatting of `aggregates` is the caller's job via the `#groupHeader` slot.
 */
export interface DataTableGroup {
  key: string
  label: string
  count: number
  aggregates?: Record<string, unknown>
}
