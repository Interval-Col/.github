// A table's sort and filters, kept in the URL with only codes and states (plan `organizacion-ui-ux`,
// 2.1). The rules and the pure functions live in `lib/tablaEnUrl.ts`; this wires them to the router.
//
//   const tabla = useTablaEnUrl({ orden: ["codigo", "titulo"], filtros: { estado: { valores: ESTADOS } } });
//   <DataTable v-model:sort="tabla.orden.value" … />
//   <MultiSelect v-model="estado" … />   with   const estado = tabla.filtro("estado");
//
// On mount it replaces a dirty incoming URL with the clean one (an unknown value, a name, an old `q`),
// so a pasted link never keeps a value this page would not write itself.
import { computed, onMounted, type WritableComputedRef } from "vue";
import type { LocationQueryRaw } from "vue-router";
import type { SortState } from "~/components/ui/data-table";
import { conFiltro, conOrden, leerFiltro, leerOrden, sanear, sinFiltros, type Consulta, type EspecTabla } from "~/lib/tablaEnUrl";

// The lib's functions only ever put strings, lists of strings or undefined in a query.
const comoQuery = (c: Consulta) => c as LocationQueryRaw;

export function useTablaEnUrl(espec: EspecTabla, ordenPorDefecto: SortState | null = null) {
  const route = useRoute();
  const router = useRouter();

  const orden: WritableComputedRef<SortState | null> = computed({
    get: () => leerOrden(route.query, espec) ?? ordenPorDefecto,
    set: (v) => {
      // A new order starts at its first page: page 3 of another order means nothing.
      router.replace({ query: comoQuery({ ...conOrden(route.query, v, espec), page: undefined }) });
    },
  });

  function filtro(clave: string): WritableComputedRef<string[]> {
    return computed({
      get: () => leerFiltro(route.query, clave, espec),
      set: (v) => {
        router.replace({ query: comoQuery(conFiltro(route.query, clave, v, espec)) });
      },
    });
  }

  function limpiar(): void {
    router.replace({ query: comoQuery(sinFiltros(route.query, espec)) });
  }

  onMounted(() => {
    const { consulta, cambio } = sanear(route.query, espec);
    if (cambio) router.replace({ query: comoQuery(consulta) });
  });

  return { orden, filtro, limpiar };
}
