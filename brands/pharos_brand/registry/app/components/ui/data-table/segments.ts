import type { DataTableGroup } from './types'

export type RowSegment<T> = { type: 'row', row: T, index: number }
export type GroupSegment = { type: 'group', group: DataTableGroup, collapsed: boolean }
export type Segment<T> = RowSegment<T> | GroupSegment

/**
 * Rows and group-header rows, interleaved in the order groups are given —
 * the mechanism behind `DataTable`'s native grouping (collapsible header
 * rows *inside* the grid, not a summary rendered beside it). Pulled out of
 * the component so it is testable without mounting Vue.
 *
 * With no `groups`/`rowGroupKey`, every row renders in order and no group
 * headers appear — the same single code path `DataTable` uses whether or
 * not the caller groups anything.
 */
export function buildSegments<T>(
  rows: T[],
  groups: DataTableGroup[] | undefined,
  rowGroupKey: ((row: T) => string) | undefined,
  collapsedGroups: string[],
): Segment<T>[] {
  if (!groups?.length || !rowGroupKey) {
    return rows.map((row, index) => ({ type: 'row', row, index }) as RowSegment<T>)
  }
  const collapsed = new Set(collapsedGroups)
  const byGroup = new Map<string, RowSegment<T>[]>()
  rows.forEach((row, index) => {
    const key = rowGroupKey(row)
    const list = byGroup.get(key)
    if (list) list.push({ type: 'row', row, index })
    else byGroup.set(key, [{ type: 'row', row, index }])
  })
  const out: Segment<T>[] = []
  for (const group of groups) {
    const isCollapsed = collapsed.has(group.key)
    out.push({ type: 'group', group, collapsed: isCollapsed })
    if (!isCollapsed) out.push(...(byGroup.get(group.key) ?? []))
  }
  return out
}
