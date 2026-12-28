// Sort and filters of a table ↔ the URL query (plan `organizacion-ui-ux`, 2.1; German, 2026-12-27).
//
// The rule: ONLY codes and states go in the URL, never a name, free text or patient data. A URL
// ends up in proxy logs, browser history and pasted chats, so «only codes and states» is enforced
// here, by an allow-list per page, not left to each page's good manners:
//   • every filter key is declared with either the closed list of its values or a strict pattern;
//     there is no default pattern, so a page cannot forget to say what a value may look like;
//   • the sort key must be one of the page's sortable columns, and the direction asc|desc;
//   • anything else — an unknown value, a name-shaped string, a value too long — is dropped on
//     read and never written back. `sanear` returns the query with those keys cleaned, so a page
//     that receives a dirty link replaces it with a clean one before anything else.
//   • a key the page did not declare is dropped too: any other key a page needs (its `page`)
//     comes with its own pattern in `otras`. Free text (`q`) is never declared, so old links that
//     carried it lose it: free text lives in the page's memory.
//
// Pure functions (no Nuxt): the composable `useTablaEnUrl` wires them to the router.
import type { SortState } from "~/components/ui/data-table";

export type Consulta = Record<string, unknown>;

/** What a filter value may be: one of a closed list, or a strict pattern. */
export type EspecFiltro = { valores: readonly string[] } | { patron: RegExp };

export interface EspecTabla {
  /** Column keys the user may sort by. */
  orden: readonly string[];
  /** Filter key in the URL → what its values may be. */
  filtros?: Record<string, EspecFiltro>;
  /** Other keys the page uses (a page number), each with a strict pattern. Every key that is
   *  neither a filter, the sort nor one of these is removed from an incoming URL. */
  otras?: Record<string, RegExp>;
}

export const CLAVE_ORDEN = "orden";
export const CLAVE_DIR = "dir";
/** No value of ours is longer: a process code, a state, a step. */
const LARGO_MAXIMO = 40;
/** A filter with more values than this is not a human choice. */
const VALORES_MAXIMOS = 50;

/** Patterns pages reuse. Each one rejects spaces, so a full name never passes. */
export const PATRONES = {
  /** A process code: three digits, optionally a subprocess (`421`, `421.02`). */
  proceso: /^\d{3}(\.\d{1,3})?$/,
  /** A lowercase state or step code: `borrador`, `sin-firmantes`, `en_curso`. */
  estado: /^[a-z][a-z0-9_-]{0,39}$/,
  /** A KB id. */
  kb: /^[a-z][a-z0-9-]{1,39}$/,
  /** A machine code of the data (a theme, a type, a batch, an origin): no spaces. */
  codigo: /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,39}$/,
  /** A page number. */
  pagina: /^[1-9]\d{0,3}$/,
} as const;

const lista = (v: unknown): string[] => (Array.isArray(v) ? v : v == null ? [] : [v]).filter(
  (x): x is string => typeof x === "string",
);

function valido(valor: string, espec: EspecFiltro): boolean {
  if (valor === "" || valor.length > LARGO_MAXIMO) return false;
  return "valores" in espec ? espec.valores.includes(valor) : espec.patron.test(valor);
}

/** The sort in the query, or null when absent or not allowed. */
export function leerOrden(q: Consulta, espec: EspecTabla): SortState | null {
  const [key] = lista(q[CLAVE_ORDEN]);
  const [dir] = lista(q[CLAVE_DIR]);
  if (!key || !espec.orden.includes(key)) return null;
  return { key, dir: dir === "asc" ? "asc" : "desc" };
}

/** The allowed values of one filter, deduplicated, in the order they came. */
export function leerFiltro(q: Consulta, clave: string, espec: EspecTabla): string[] {
  const e = espec.filtros?.[clave];
  if (!e) return [];
  return [...new Set(lista(q[clave]).filter((v) => valido(v, e)))].slice(0, VALORES_MAXIMOS);
}

/** The query with the sort set (null removes it). Other keys untouched. */
export function conOrden(q: Consulta, orden: SortState | null, espec: EspecTabla): Consulta {
  const ok = orden && espec.orden.includes(orden.key);
  return { ...q, [CLAVE_ORDEN]: ok ? orden.key : undefined, [CLAVE_DIR]: ok ? orden.dir : undefined };
}

/** The query with one filter set; values that are not allowed are dropped, never written. */
export function conFiltro(q: Consulta, clave: string, valores: string[], espec: EspecTabla): Consulta {
  if (!espec.filtros?.[clave]) return q;
  const limpios = leerFiltro({ [clave]: valores }, clave, espec);
  return { ...q, [clave]: limpios.length ? limpios : undefined };
}

/** The query with every filter of the spec removed (the «Quitar filtros» of a page); the sort stays. */
export function sinFiltros(q: Consulta, espec: EspecTabla): Consulta {
  const fuera = Object.fromEntries(Object.keys(espec.filtros ?? {}).map((k) => [k, undefined]));
  return { ...q, ...fuera };
}

/** The query this page should be at: only its declared keys, each with allowed values. `cambio`
 *  says whether it differs from the input (then the page replaces the URL). */
export function sanear(q: Consulta, espec: EspecTabla): { consulta: Consulta; cambio: boolean } {
  const out: Consulta = {};
  for (const [k, patron] of Object.entries(espec.otras ?? {})) {
    const [v] = lista(q[k]);
    if (v !== undefined && v.length <= LARGO_MAXIMO && patron.test(v)) out[k] = v;
  }
  const orden = leerOrden(q, espec);
  if (orden) Object.assign(out, { [CLAVE_ORDEN]: orden.key, [CLAVE_DIR]: orden.dir });
  for (const k of Object.keys(espec.filtros ?? {})) {
    const v = leerFiltro(q, k, espec);
    if (v.length) out[k] = v.length === 1 ? v[0] : v;
  }
  return { consulta: out, cambio: firma(out) !== firma(q) };
}

/** A stable comparison of two queries (key order and one-vs-list do not matter). */
function firma(q: Consulta): string {
  return JSON.stringify(
    Object.keys(q)
      .filter((k) => q[k] !== undefined)
      .sort()
      .map((k) => [k, lista(q[k])]),
  );
}
