<script setup lang="ts">
// PqrFormulario — registrar una PQR desde cualquier app Pháros del personal (plan PQR, 4.1;
// recorrido (a) aprobado; diseño pqr-v1 §1, §3.1, §7, §10, §11).
//
// Reglas que este componente sostiene (no son opciones):
//   • Solo habla con `${apiBase}/pqr` — el BFF de la propia app. El navegador nunca llama a Organización.
//   • Antes del primer campo dice que una queja del personal sobre otro proceso es un EVENTO.
//   • «No escribas números de documento ni resultados aquí» va junto al texto libre y no se cierra.
//   • El aviso de datos va ANTES del contacto, y la casilla «Le leí el aviso y autorizó» empieza
//     SIN marcar. Sin autorización el cuerpo no lleva ni la llave `contacto` (ni la orden).
//   • La marca la pone la app anfitriona (`marca`), nunca la persona: el cuerpo no la lleva, y
//     el servidor la deriva de la app que llama. Solo elige la versión del aviso.
//   • Tras registrar se muestran SOLO el consecutivo y el recibo, y el formulario se vacía.
//   • Nada se guarda en el navegador: ni borrador, ni contacto.
//
// Colores y tipografía: solo el contrato de tokens (tokens.css). Spec: ./README.md
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { crearPqrApi, ErrorPqrApi } from '@/lib/pqrApi'
import type { FetchLike } from '@/lib/eventosApi'
import type { PqrApi } from '@/lib/pqrApi'
import { SEDES } from '../eventos/types'
import type { ProcesoOpcion, Sede } from '../eventos/types'
import {
  AVISO_PENDIENTE, AVISO_VERSION_PROVISIONAL, CLASES_PETICION, ERRORES_PQR, SOLO_DIGITOS, TEXTOS_PQR, TIPOS_PQR, VIAS_PQR,
  camposDelCliente, construirCuerpo, faltaDelRegistro, formularioSucio, formularioVacio, pideOrden, seGuardaComoReclamo,
} from './types'
import type { ErrorDePqr, FormularioPqr, MarcaPqr } from './types'

const props = withDefaults(defineProps<{
  /** Ruta de la app anfitriona, relativa al origen (`/<app>/api`). El componente añade `/pqr`. */
  apiBase: string
  /** Nombre de la app anfitriona, tal como se lee («Pháros LIS»). Solo se muestra. */
  app: string
  /** Pantalla desde la que se abrió (identificador). Solo se muestra: la PQR no la guarda. */
  pantalla: string
  /** La marca de la app anfitriona. Elige el aviso de datos; nunca viaja en el cuerpo. */
  marca: MarcaPqr
  /** Procesos del mapa, si la app los tiene. Sin lista, el campo «Proceso relacionado» no se muestra. */
  procesos?: ProcesoOpcion[]
  /** Sede con la que arranca (la de la sesión), si la app la conoce. Solo LCH. */
  sedeInicial?: Sede | null
  /** Orden de servicio abierta en la pantalla. SUGERENCIA: se usa solo si quien registra la elige. */
  ordenSugerida?: string | null
  /** ¿Puede la app abrir «Reportar un evento»? Si sí, el aviso del principio ofrece ir allá. */
  puedeIrAEvento?: boolean
  /** Encabezados extra por llamada (CSRF). Nunca secretos de servicio. */
  headers?: () => Record<string, string>
  /** Solo para pruebas: reemplaza el `fetch` del navegador. */
  fetcher?: FetchLike
  /** Para pruebas: reemplaza el cliente completo. */
  api?: PqrApi
  class?: string
}>(), {
  procesos: () => [],
  sedeInicial: null,
  ordenSugerida: null,
  puedeIrAEvento: false,
})

const emit = defineEmits<{
  'registrada': [pqr: { consecutivo: string, recibo: string }]
  'cancelar': []
  'ir-a-evento': []
  'error': [error: ErrorDePqr]
  /** `true` mientras cerrar el panel perdería algo: un formulario con datos o el resultado único. */
  'ocupado': [ocupado: boolean]
}>()

const api = computed(() => props.api ?? crearPqrApi({
  apiBase: props.apiBase, headers: props.headers, fetch: props.fetcher,
}))

const vacio = () => formularioVacio(props.sedeInicial)
const f = reactive<FormularioPqr>(vacio())

const enviando = ref(false)
const fallo = ref<ErrorDePqr | null>(null)
const resultado = ref<{ consecutivo: string, recibo: string } | null>(null)
const cajaResultado = ref<HTMLElement | null>(null)

const lch = computed(() => props.marca === 'lch')
const conOrden = computed(() => pideOrden(props.marca))
const definicion = computed(() => TIPOS_PQR.find(t => t.id === f.tipo)?.definicion ?? '')
const comoReclamo = computed(() => seGuardaComoReclamo(f))
const ordenSugeridaLimpia = computed(() => (props.ordenSugerida ?? '').trim())
const haySugerencia = computed(() => conOrden.value && SOLO_DIGITOS.test(ordenSugeridaLimpia.value))

const ocupado = computed(() => resultado.value !== null || formularioSucio(f, props.sedeInicial))
watch(ocupado, v => emit('ocupado', v), { immediate: true })

// La sede de la sesión puede llegar después de abrir el panel: si nadie tocó el formulario, la sede
// sigue a la nueva (y el formulario sigue limpio); si ya lo tocaron, lo escrito no se pisa.
watch(() => props.sedeInicial, (nueva, vieja) => {
  if (!formularioSucio(f, vieja ?? null)) f.sede = nueva ?? ''
})

// «Ir a reportar un evento» cierra la PQR. Con algo escrito, primero se pregunta: no se descarta en silencio.
const confirmarEvento = ref(false)
function irAEvento() {
  if (formularioSucio(f, props.sedeInicial) && !confirmarEvento.value) {
    confirmarEvento.value = true
    return
  }
  confirmarEvento.value = false
  emit('ir-a-evento')
}

// La orden solo lleva dígitos: lo demás se quita mientras se escribe. El formato (y el largo) lo valida
// el servidor y nunca se escribe aquí: este repositorio es público.
watch(() => f.orden, (v) => { const d = v.replace(/\D/g, ''); if (d !== v) f.orden = d })

// Retirar la autorización borra lo escrito en el contacto: no se queda en memoria esperando.
watch(() => f.autoriza, (si) => {
  if (!si) Object.assign(f, { representante: false, nombre: '', contacto: '', direccion: '', entidad: '', orden: '' })
})

/** Los controles que señaló el servidor (422), ya con el nombre del formulario. */
const marcados = computed(() => new Set(fallo.value?.causa === 'validacion' ? camposDelCliente(fallo.value.campos) : []))
const marcado = (c: keyof FormularioPqr) => marcados.value.has(c)
/** El texto bajo un campo señalado: el del servidor si señaló SOLO ese campo, si no el genérico. */
const errorDe = (c: keyof FormularioPqr) => {
  const f1 = fallo.value
  return f1 && f1.causa === 'validacion' && marcados.value.size === 1 && marcados.value.has(c) && f1.mensaje !== ERRORES_PQR.validacion
    ? f1.mensaje
    : TEXTOS_PQR.campoRevisar
}
/** `aria-describedby`: la ayuda fija del campo y, si el servidor lo señaló, su error. */
const descrito = (c: keyof FormularioPqr, fija?: string) =>
  [fija, marcado(c) ? `pg-pqr-err-${c}` : undefined].filter(Boolean).join(' ') || undefined

async function enviar() {
  fallo.value = null
  const falta = faltaDelRegistro(f)
  if (falta) {
    fallo.value = { causa: 'validacion', mensaje: falta }
    return
  }
  enviando.value = true
  try {
    const r = await api.value.registrar(construirCuerpo(f, props.marca))
    resultado.value = { consecutivo: r.consecutivo, recibo: r.recibo }
    // Nada de lo que dijo la persona se queda en pantalla (§10): el formulario se vacía al enviarse.
    Object.assign(f, vacio())
    emit('registrada', { consecutivo: r.consecutivo, recibo: r.recibo })
    await nextTick()
    cajaResultado.value?.focus()
  } catch (e) {
    const detalle = e instanceof ErrorPqrApi ? e.detalle : { causa: 'otro', mensaje: ERRORES_PQR.otro } as ErrorDePqr
    fallo.value = detalle // lo escrito se conserva para corregirlo; el error no lo repite
    emit('error', detalle)
  } finally {
    enviando.value = false
  }
}

function otra() {
  Object.assign(f, vacio())
  resultado.value = null
  fallo.value = null
}

const campo = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-status-error'
</script>

<template>
  <div :class="cn('space-y-3 text-sm', props.class)" data-pg-pqr>
    <p class="text-xs text-muted-foreground">
      {{ TEXTOS_PQR.abiertoDesde }}: <span class="font-mono" data-pg-pqr-origen>{{ app }} / {{ pantalla }}</span>
    </p>

    <!-- Registrada: solo el consecutivo y el recibo. Ni el texto ni el contacto vuelven a mostrarse. -->
    <div v-if="resultado" class="space-y-3" data-pg-pqr-registrada>
      <div ref="cajaResultado" role="status" tabindex="-1" class="space-y-1 rounded-md border border-status-success bg-status-success-bg px-3 py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <p class="font-semibold">{{ TEXTOS_PQR.registrada }}</p>
        <p>
          {{ TEXTOS_PQR.consecutivo }}: <span class="font-mono" data-pg-pqr-consecutivo>{{ resultado.consecutivo }}</span>
          · {{ TEXTOS_PQR.recibo }}: <span class="font-mono" data-pg-pqr-recibo>{{ resultado.recibo }}</span>
        </p>
        <p class="text-xs text-muted-foreground">{{ TEXTOS_PQR.registradaNota }}</p>
      </div>
      <div class="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" data-pg-pqr-otra @click="otra">{{ TEXTOS_PQR.otra }}</Button>
        <Button type="button" size="sm" @click="emit('cancelar')">{{ TEXTOS_PQR.cerrar }}</Button>
      </div>
    </div>

    <form v-else class="space-y-3" autocomplete="off" novalidate data-pg-pqr-form @submit.prevent="enviar">
      <p class="rounded-md border border-status-info bg-status-info-bg px-3 py-2" data-pg-pqr-aviso-evento>
        {{ TEXTOS_PQR.avisoEvento }}
        <Button v-if="puedeIrAEvento" type="button" variant="link" size="sm" class="h-auto p-0" data-pg-pqr-ir-evento @click="irAEvento">
          {{ TEXTOS_PQR.irAEvento }}
        </Button>
      </p>
      <div v-if="confirmarEvento" role="alert" class="space-y-2 rounded-md border border-status-warning bg-status-warning-bg px-3 py-2" data-pg-pqr-confirmar-evento>
        <p>{{ TEXTOS_PQR.irAEventoConfirma }}</p>
        <div class="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" data-pg-pqr-seguir @click="confirmarEvento = false">{{ TEXTOS_PQR.irAEventoSeguir }}</Button>
          <Button type="button" size="sm" data-pg-pqr-descartar @click="irAEvento">{{ TEXTOS_PQR.irAEventoDescartar }}</Button>
        </div>
      </div>

      <div class="grid gap-3 sm:grid-cols-2">
        <div class="space-y-1">
          <label for="pg-pqr-tipo" class="font-medium">{{ TEXTOS_PQR.tipo }}</label>
          <select id="pg-pqr-tipo" v-model="f.tipo" :class="campo" :aria-invalid="marcado('tipo')" :aria-describedby="descrito('tipo', 'pg-pqr-tipo-ayuda')" data-pg-campo="tipo">
            <option v-for="t in TIPOS_PQR" :key="t.id" :value="t.id">{{ t.label }}</option>
          </select>
          <p v-if="marcado('tipo')" id="pg-pqr-err-tipo" class="text-xs text-status-error">{{ errorDe('tipo') }}</p>
          <p id="pg-pqr-tipo-ayuda" class="text-xs text-muted-foreground">{{ definicion }}</p>
        </div>

        <div v-if="f.tipo === 'peticion'" class="space-y-1">
          <label for="pg-pqr-clase" class="font-medium">{{ TEXTOS_PQR.clase }}</label>
          <select id="pg-pqr-clase" v-model="f.peticion_clase" :class="campo" :aria-invalid="marcado('peticion_clase')" :aria-describedby="descrito('peticion_clase')" data-pg-campo="peticion_clase">
            <option v-for="c in CLASES_PETICION" :key="c.id" :value="c.id">{{ c.label }}</option>
          </select>
          <p v-if="marcado('peticion_clase')" id="pg-pqr-err-peticion_clase" class="text-xs text-status-error">{{ errorDe('peticion_clase') }}</p>
        </div>

        <div v-if="f.tipo === 'peticion' && f.peticion_clase === 'copias'" class="space-y-1">
          <label for="pg-pqr-copias" class="font-medium">{{ TEXTOS_PQR.copias }}</label>
          <select id="pg-pqr-copias" v-model="f.copias_urgencia" :class="campo" :aria-invalid="marcado('copias_urgencia')" :aria-describedby="descrito('copias_urgencia')" data-pg-campo="copias">
            <option value="">{{ TEXTOS_PQR.copiasElige }}</option>
            <option value="si">Sí</option>
            <option value="no">No</option>
          </select>
          <p v-if="marcado('copias_urgencia')" id="pg-pqr-err-copias_urgencia" class="text-xs text-status-error">{{ errorDe('copias_urgencia') }}</p>
          <p v-if="comoReclamo" role="status" class="rounded-md border border-status-warning bg-status-warning-bg px-2 py-1.5 text-xs" data-pg-pqr-copias-reclamo>
            {{ TEXTOS_PQR.copiasReclamo }}
          </p>
        </div>

        <div class="space-y-1">
          <label for="pg-pqr-via" class="font-medium">{{ TEXTOS_PQR.via }}</label>
          <select id="pg-pqr-via" v-model="f.via" :class="campo" :aria-invalid="marcado('via')" :aria-describedby="descrito('via')" data-pg-campo="via">
            <option v-for="v in VIAS_PQR" :key="v.id" :value="v.id">{{ v.label }}</option>
          </select>
          <p v-if="marcado('via')" id="pg-pqr-err-via" class="text-xs text-status-error">{{ errorDe('via') }}</p>
        </div>

        <div v-if="lch" class="space-y-1">
          <label for="pg-pqr-sede" class="font-medium">{{ TEXTOS_PQR.sede }}</label>
          <select id="pg-pqr-sede" v-model="f.sede" :class="campo" :aria-invalid="marcado('sede')" :aria-describedby="descrito('sede')" data-pg-campo="sede">
            <option value="">{{ TEXTOS_PQR.sedeSinIndicar }}</option>
            <option v-for="s in SEDES" :key="s.id" :value="s.id">{{ s.label }}</option>
          </select>
          <p v-if="marcado('sede')" id="pg-pqr-err-sede" class="text-xs text-status-error">{{ errorDe('sede') }}</p>
        </div>

        <div v-if="lch && procesos.length" class="space-y-1">
          <label for="pg-pqr-proceso" class="font-medium">{{ TEXTOS_PQR.proceso }}</label>
          <select id="pg-pqr-proceso" v-model="f.proceso" :class="campo" :aria-invalid="marcado('proceso')" :aria-describedby="descrito('proceso')" data-pg-campo="proceso">
            <option value="">{{ TEXTOS_PQR.procesoNoSe }}</option>
            <option v-for="p in procesos" :key="p.codigo" :value="p.codigo">{{ p.codigo }} · {{ p.nombre }}</option>
          </select>
          <p v-if="marcado('proceso')" id="pg-pqr-err-proceso" class="text-xs text-status-error">{{ errorDe('proceso') }}</p>
        </div>
      </div>

      <div class="space-y-1">
        <label for="pg-pqr-que" class="font-medium">{{ TEXTOS_PQR.quePaso }}</label>
        <textarea
          id="pg-pqr-que" v-model="f.descripcion" rows="3" maxlength="4000" autocomplete="off"
          :class="cn('w-full rounded-md border bg-background px-2 py-1.5 text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50', fallo?.causa === 'phi' ? 'border-status-error' : 'border-input')"
          :aria-invalid="fallo?.causa === 'phi' || marcado('descripcion')"
          :aria-describedby="descrito('descripcion', 'pg-pqr-regla-phi')"
          :placeholder="TEXTOS_PQR.quePasoPlaceholder"
          data-pg-campo="descripcion"
        />
        <p id="pg-pqr-regla-phi" class="text-xs font-semibold" data-pg-pqr-regla-phi>{{ TEXTOS_PQR.reglaPhi }}</p>
        <p v-if="marcado('descripcion')" id="pg-pqr-err-descripcion" class="text-xs text-status-error">{{ errorDe('descripcion') }}</p>
      </div>

      <!-- El aviso va ANTES del contacto. La casilla empieza sin marcar: el silencio no autoriza. -->
      <section class="space-y-2 rounded-md border border-border p-3" data-pg-pqr-aviso>
        <h3 class="font-semibold">{{ TEXTOS_PQR.avisoTitulo }}</h3>
        <p class="rounded-md bg-muted px-3 py-2 italic" data-pg-pqr-aviso-texto>{{ AVISO_PENDIENTE[marca] }}</p>
        <p class="text-xs text-muted-foreground">
          {{ TEXTOS_PQR.avisoLeer }} <span class="font-mono" data-pg-pqr-aviso-version>{{ AVISO_VERSION_PROVISIONAL[marca] }}</span>
        </p>
        <label class="flex items-center gap-2"><input v-model="f.autoriza" type="checkbox" :aria-invalid="marcado('autoriza')" :aria-describedby="descrito('autoriza')" data-pg-campo="autoriza"> {{ TEXTOS_PQR.autoriza }}</label>
        <p v-if="marcado('autoriza')" id="pg-pqr-err-autoriza" class="text-xs text-status-error">{{ errorDe('autoriza') }}</p>
        <label v-if="f.autoriza" class="flex items-center gap-2"><input v-model="f.representante" type="checkbox" :aria-invalid="marcado('representante')" :aria-describedby="descrito('representante')" data-pg-campo="representante"> {{ TEXTOS_PQR.representante }}</label>
        <p v-if="marcado('representante')" id="pg-pqr-err-representante" class="text-xs text-status-error">{{ errorDe('representante') }}</p>
        <p v-else-if="!f.autoriza" role="status" class="rounded-md border border-status-warning bg-status-warning-bg px-3 py-2 text-xs" data-pg-pqr-sin-contacto>
          {{ TEXTOS_PQR.sinAutorizacion }}
        </p>
      </section>

      <fieldset v-if="f.autoriza" class="space-y-2 rounded-md border border-status-warning bg-status-warning-bg p-3" data-pg-pqr-contacto>
        <legend class="px-1 font-semibold">{{ TEXTOS_PQR.contactoTitulo }}</legend>
        <p class="text-xs">{{ TEXTOS_PQR.contactoNota }}</p>
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1">
            <label for="pg-pqr-nombre" class="font-medium">{{ TEXTOS_PQR.nombre }}</label>
            <input id="pg-pqr-nombre" v-model="f.nombre" type="text" maxlength="160" autocomplete="off" :class="campo" :aria-invalid="marcado('nombre')" :aria-describedby="descrito('nombre')" data-pg-campo="nombre">
            <p v-if="marcado('nombre')" id="pg-pqr-err-nombre" class="text-xs text-status-error">{{ errorDe('nombre') }}</p>
          </div>
          <div class="space-y-1">
            <label for="pg-pqr-medio" class="font-medium">{{ TEXTOS_PQR.medio }}</label>
            <select id="pg-pqr-medio" v-model="f.medio" :class="campo" :aria-invalid="marcado('medio')" :aria-describedby="descrito('medio')" data-pg-campo="medio">
              <option value="correo">{{ TEXTOS_PQR.correo }}</option>
              <option value="telefono">{{ TEXTOS_PQR.telefono }}</option>
            </select>
            <p v-if="marcado('medio')" id="pg-pqr-err-medio" class="text-xs text-status-error">{{ errorDe('medio') }}</p>
          </div>
          <div class="space-y-1">
            <label for="pg-pqr-contacto" class="font-medium">{{ TEXTOS_PQR.contacto }}</label>
            <input id="pg-pqr-contacto" v-model="f.contacto" :type="f.medio === 'correo' ? 'email' : 'tel'" maxlength="160" autocomplete="off" :class="campo" :aria-invalid="marcado('contacto')" :aria-describedby="descrito('contacto')" data-pg-campo="contacto">
            <p v-if="marcado('contacto')" id="pg-pqr-err-contacto" class="text-xs text-status-error">{{ errorDe('contacto') }}</p>
          </div>
          <div class="space-y-1">
            <label for="pg-pqr-dir" class="font-medium">{{ TEXTOS_PQR.direccion }}</label>
            <input id="pg-pqr-dir" v-model="f.direccion" type="text" maxlength="160" autocomplete="off" :class="campo" :aria-invalid="marcado('direccion')" :aria-describedby="descrito('direccion')" data-pg-campo="direccion">
            <p v-if="marcado('direccion')" id="pg-pqr-err-direccion" class="text-xs text-status-error">{{ errorDe('direccion') }}</p>
          </div>
          <div class="space-y-1">
            <label for="pg-pqr-ent" class="font-medium">{{ TEXTOS_PQR.entidad }}</label>
            <input id="pg-pqr-ent" v-model="f.entidad" type="text" maxlength="160" autocomplete="off" :class="campo" :aria-invalid="marcado('entidad')" :aria-describedby="descrito('entidad')" data-pg-campo="entidad">
            <p v-if="marcado('entidad')" id="pg-pqr-err-entidad" class="text-xs text-status-error">{{ errorDe('entidad') }}</p>
          </div>
          <div v-if="conOrden" class="space-y-1">
            <label for="pg-pqr-orden" class="font-medium">{{ TEXTOS_PQR.orden }}</label>
            <input id="pg-pqr-orden" v-model="f.orden" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" :class="campo" :aria-invalid="marcado('orden')" :aria-describedby="descrito('orden', 'pg-pqr-orden-ayuda')" data-pg-campo="orden">
            <p v-if="marcado('orden')" id="pg-pqr-err-orden" class="text-xs text-status-error">{{ errorDe('orden') }}</p>
            <p id="pg-pqr-orden-ayuda" class="text-xs">{{ TEXTOS_PQR.ordenAyuda }}</p>
            <Button v-if="haySugerencia && f.orden !== ordenSugeridaLimpia" type="button" variant="link" size="sm" class="h-auto p-0" data-pg-pqr-usar-orden @click="f.orden = ordenSugeridaLimpia">
              {{ TEXTOS_PQR.ordenUsar(ordenSugeridaLimpia) }}
            </Button>
          </div>
          <p v-else class="self-end text-xs">{{ TEXTOS_PQR.ordenSinMarca }}</p>
        </div>
      </fieldset>

      <!-- Rechazo del portón de datos: los NOMBRES de las reglas, jamás el texto. -->
      <div v-if="fallo?.causa === 'phi'" role="alert" class="rounded-md border border-status-error bg-status-error-bg px-3 py-2" data-pg-pqr-rechazo-phi>
        <p class="font-semibold">{{ fallo.mensaje }}</p>
        <p v-if="fallo.reglas?.length">{{ TEXTOS_PQR.rechazoPhiReglas }}: <span class="font-mono">{{ fallo.reglas.join(', ') }}</span>.</p>
        <p>{{ TEXTOS_PQR.rechazoPhiPie }}</p>
      </div>
      <p v-else-if="fallo" role="alert" class="rounded-md border border-status-error bg-status-error-bg px-3 py-2" data-pg-pqr-error>
        {{ fallo.mensaje }}
      </p>

      <div class="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" :disabled="enviando" @click="emit('cancelar')">{{ TEXTOS_PQR.cancelar }}</Button>
        <Button type="submit" size="sm" :disabled="enviando" data-pg-pqr-enviar>{{ enviando ? TEXTOS_PQR.enviando : TEXTOS_PQR.enviar }}</Button>
      </div>
    </form>
  </div>
</template>
